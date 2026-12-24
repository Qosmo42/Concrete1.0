import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { BUSINESS_TIME_ZONE } from "@/config/business-time";
import { calculateCartTotals } from "@/lib/financial";
import { getBusinessDateKey } from "@/lib/business-time";
import { prisma } from "@/server/db";
import { SalesApiError } from "@/server/sales-api-response";

const SALE_INCLUDE = {
  items: {
    orderBy: { id: "asc" },
    select: {
      id: true,
      productId: true,
      productNameSnapshot: true,
      productNameArSnapshot: true,
      skuSnapshot: true,
      quantity: true,
      unitPriceMinor: true,
      lineTotalMinor: true,
    },
  },
};

function isPrismaCode(error, code) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

function isRequestIdConflict(error) {
  if (!isPrismaCode(error, "P2002")) return false;
  const target = Array.isArray(error.meta?.target) ? error.meta.target.join(" ") : String(error.meta?.target ?? "");
  return target.includes("checkoutRequestId");
}

export function hashCheckoutRequest(input) {
  const canonical = {
    items: [...input.items]
      .sort((first, second) => first.productId.localeCompare(second.productId))
      .map(({ productId, quantity, expectedPriceMinor }) => ({
        productId,
        quantity,
        expectedPriceMinor,
      })),
    discountType: input.discountType,
    discountValue: input.discountValue,
    paymentMethod: input.paymentMethod,
    amountReceivedMinor: input.amountReceivedMinor ?? null,
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function replayExistingSale(sale, requestHash) {
  if (sale.checkoutRequestHash !== requestHash) {
    throw new SalesApiError("duplicate_request_conflict", 409);
  }
  return { sale, replayed: true };
}

async function findExistingSale(checkoutRequestId, requestHash) {
  const sale = await prisma.sale.findUnique({
    where: { checkoutRequestId },
    include: SALE_INCLUDE,
  });
  return sale ? replayExistingSale(sale, requestHash) : null;
}

function checkoutTotals(products, input) {
  const lines = input.items.map((item) => {
    const product = products.get(item.productId);
    return {
      productId: product.id,
      unitPriceMinor: product.priceMinor,
      quantity: item.quantity,
    };
  });
  try {
    return calculateCartTotals(lines, {
      type: input.discountType,
      value: input.discountValue,
    });
  } catch (error) {
    if (error instanceof RangeError) {
      const code = input.discountType === "AMOUNT" ? "invalid_discount" : "invalid_total";
      throw new SalesApiError(code, 400);
    }
    throw error;
  }
}

async function createSaleTransaction(tx, input, requestHash) {
  const existing = await tx.sale.findUnique({
    where: { checkoutRequestId: input.checkoutRequestId },
    include: SALE_INCLUDE,
  });
  if (existing) return replayExistingSale(existing, requestHash);

  const products = await tx.product.findMany({
    where: { id: { in: input.items.map(({ productId }) => productId) } },
    select: {
      id: true,
      name: true,
      nameAr: true,
      sku: true,
      priceMinor: true,
      stockQuantity: true,
      isActive: true,
    },
  });
  const productById = new Map(products.map((product) => [product.id, product]));
  const missingProductIds = input.items
    .filter(({ productId }) => !productById.has(productId))
    .map(({ productId }) => productId);
  if (missingProductIds.length) {
    throw new SalesApiError("product_not_found", 404, { productIds: missingProductIds });
  }

  const inactiveProducts = input.items
    .filter(({ productId }) => !productById.get(productId).isActive)
    .map(({ productId }) => productId);
  if (inactiveProducts.length) {
    throw new SalesApiError("inactive_product", 409, { productIds: inactiveProducts });
  }

  const changedProducts = input.items.flatMap((item) => {
    const product = productById.get(item.productId);
    return product.priceMinor === item.expectedPriceMinor
      ? []
      : [{
          productId: product.id,
          name: product.name,
          nameAr: product.nameAr,
          expectedPriceMinor: item.expectedPriceMinor,
          currentPriceMinor: product.priceMinor,
        }];
  });
  if (changedProducts.length) {
    throw new SalesApiError("price_changed", 409, { changedProducts });
  }

  const insufficientStock = input.items
    .filter(({ productId, quantity }) => productById.get(productId).stockQuantity < quantity)
    .map(({ productId }) => productId);
  if (insufficientStock.length) {
    throw new SalesApiError("insufficient_stock", 409, { productIds: insufficientStock });
  }

  const totals = checkoutTotals(productById, input);
  if (input.paymentMethod === "CASH" && input.amountReceivedMinor < totals.grandTotalMinor) {
    throw new SalesApiError("insufficient_payment", 400);
  }

  for (const item of input.items) {
    const product = productById.get(item.productId);
    const updated = await tx.product.updateMany({
      where: {
        id: item.productId,
        isActive: true,
        priceMinor: product.priceMinor,
        stockQuantity: { gte: item.quantity },
      },
      data: { stockQuantity: { decrement: item.quantity } },
    });
    if (updated.count !== 1) {
      const current = await tx.product.findUnique({
        where: { id: item.productId },
        select: { isActive: true, priceMinor: true, stockQuantity: true },
      });
      if (!current) throw new SalesApiError("product_not_found", 404, { productIds: [item.productId] });
      if (!current.isActive) throw new SalesApiError("inactive_product", 409, { productIds: [item.productId] });
      if (current.priceMinor !== item.expectedPriceMinor) {
        throw new SalesApiError("price_changed", 409, {
          changedProducts: [{
            productId: item.productId,
            name: product.name,
            nameAr: product.nameAr,
            expectedPriceMinor: item.expectedPriceMinor,
            currentPriceMinor: current.priceMinor,
          }],
        });
      }
      if (current.stockQuantity < item.quantity) {
        throw new SalesApiError("insufficient_stock", 409, { productIds: [item.productId] });
      }
      throw new SalesApiError("concurrent_checkout_conflict", 409);
    }
  }

  const createdAt = new Date();
  const dateKey = getBusinessDateKey(createdAt, BUSINESS_TIME_ZONE);
  const sequence = await tx.invoiceSequence.upsert({
    where: { dateKey },
    create: { dateKey, lastNumber: 1 },
    update: { lastNumber: { increment: 1 } },
    select: { lastNumber: true },
  });
  const invoiceNumber = `NQ-${dateKey}-${String(sequence.lastNumber).padStart(4, "0")}`;
  const paidAmountMinor = input.paymentMethod === "CASH"
    ? input.amountReceivedMinor
    : totals.grandTotalMinor;

  const sale = await tx.sale.create({
    data: {
      invoiceNumber,
      checkoutRequestId: input.checkoutRequestId,
      checkoutRequestHash: requestHash,
      subtotalMinor: totals.subtotalMinor,
      discountType: input.discountType,
      discountValue: input.discountValue,
      discountMinor: totals.discountMinor,
      totalMinor: totals.grandTotalMinor,
      paymentMethod: input.paymentMethod,
      paidAmountMinor,
      changeAmountMinor: paidAmountMinor - totals.grandTotalMinor,
      createdAt,
      items: {
        create: totals.items.map((line) => {
          const product = productById.get(line.productId);
          return {
            productId: product.id,
            productNameSnapshot: product.name,
            productNameArSnapshot: product.nameAr,
            skuSnapshot: product.sku,
            quantity: line.quantity,
            unitPriceMinor: line.unitPriceMinor,
            lineTotalMinor: line.lineTotalMinor,
          };
        }),
      },
    },
    include: SALE_INCLUDE,
  });
  return { sale, replayed: false };
}

export async function createCheckoutSale(input, requestHash) {
  const existing = await findExistingSale(input.checkoutRequestId, requestHash);
  if (existing) return existing;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(
        (tx) => createSaleTransaction(tx, input, requestHash),
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5_000,
          timeout: 15_000,
        },
      );
    } catch (error) {
      if (isPrismaCode(error, "P2034") && attempt < 2) continue;
      if (isRequestIdConflict(error)) {
        const duplicate = await findExistingSale(input.checkoutRequestId, requestHash);
        if (duplicate) return duplicate;
      }
      throw error;
    }
  }
  throw new SalesApiError("concurrent_checkout_conflict", 409);
}

export { SALE_INCLUDE };
