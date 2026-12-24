import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BUSINESS_TIME_ZONE } from "@/config/business-time";
import { getBusinessDateKey, getBusinessDayRangeForKey, getRecentBusinessDateKeys } from "@/lib/business-time";

vi.mock("server-only", () => ({}));

const databaseDescribe = process.env.NOQTA_RUN_DB_TESTS === "1" ? describe : describe.skip;
const runToken = randomUUID().replaceAll("-", "").toUpperCase();
const skuPrefix = `T3-${runToken}-`;
const categoryKey = `task03-${runToken.toLowerCase()}`;
const requestIds = new Set();
const productIds = new Set();
let prisma;
let salesRoute;
let saleRoute;
let dailyRoute;
let categoryId;

function request(url, body) {
  return { url: `http://localhost${url}`, json: async () => body };
}

function newCheckout(product, overrides = {}) {
  const checkoutRequestId = randomUUID();
  requestIds.add(checkoutRequestId);
  return {
    items: [{
      productId: product.id,
      quantity: 1,
      expectedPriceMinor: product.priceMinor,
    }],
    discountType: "NONE",
    discountValue: 0,
    paymentMethod: "CASH",
    amountReceivedMinor: product.priceMinor,
    checkoutRequestId,
    ...overrides,
  };
}

async function createProduct({ priceMinor = 1250, stockQuantity = 4, name = "Test product" } = {}) {
  const index = productIds.size + 1;
  const product = await prisma.product.create({
    data: {
      name: `${name} ${index}`,
      nameAr: `منتج ${index}`,
      sku: `${skuPrefix}${index}`,
      barcode: null,
      description: "Synthetic Task 03 integration fixture.",
      categoryId,
      priceMinor,
      stockQuantity,
      isActive: true,
    },
  });
  productIds.add(product.id);
  return product;
}

async function postCheckout(input) {
  return salesRoute.POST(request("/api/sales", input));
}

databaseDescribe("sales, checkout, and dashboard against the dedicated test database", () => {
  beforeAll(async () => {
    const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
    if (
      databaseUrl.protocol !== "postgresql:" ||
      databaseUrl.hostname !== "127.0.0.1" ||
      databaseUrl.port !== "55433" ||
      databaseUrl.pathname !== "/noqta_test"
    ) {
      throw new Error("Sales integration tests require the dedicated local noqta_test database.");
    }

    ({ prisma } = await import("@/server/db"));
    salesRoute = await import("@/app/api/sales/route");
    saleRoute = await import("@/app/api/sales/[id]/route");
    dailyRoute = await import("@/app/api/dashboard/daily/route");
    const category = await prisma.category.create({
      data: {
        name: `Task 03 ${runToken}`,
        nameAr: `اختبار ${runToken}`,
        nameNormalized: categoryKey,
      },
    });
    categoryId = category.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      const requestValues = [...requestIds];
      const sales = requestValues.length
        ? await prisma.sale.findMany({
            where: { checkoutRequestId: { in: requestValues } },
            select: { id: true },
          })
        : [];
      const saleIds = sales.map(({ id }) => id);
      if (saleIds.length) {
        await prisma.saleItem.deleteMany({ where: { saleId: { in: saleIds } } });
        await prisma.sale.deleteMany({ where: { id: { in: saleIds } } });
      }
      if (productIds.size) await prisma.product.deleteMany({ where: { id: { in: [...productIds] } } });
      if (categoryId) await prisma.category.delete({ where: { id: categoryId } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it("records cash, rounded percentage discount, change, snapshots, stock, and an idempotent replay", async () => {
    const product = await createProduct({ priceMinor: 1250, stockQuantity: 4, name: "Snapshot lamp" });
    const input = newCheckout(product, {
      items: [{ productId: product.id, quantity: 2, expectedPriceMinor: product.priceMinor }],
      discountType: "PERCENTAGE",
      discountValue: 1250,
      amountReceivedMinor: 2500,
    });
    const firstResponse = await postCheckout(input);
    expect(firstResponse.status).toBe(201);
    const first = await firstResponse.json();
    expect(first.sale).toMatchObject({
      subtotalMinor: 2500,
      discountMinor: 313,
      totalMinor: 2187,
      paidAmountMinor: 2500,
      changeAmountMinor: 313,
      paymentMethod: "CASH",
    });
    expect(first.sale.invoiceNumber).toMatch(/^NQ-\d{8}-\d{4,}$/);
    expect(first.sale.items[0]).toMatchObject({
      productNameSnapshot: product.name,
      productNameArSnapshot: product.nameAr,
      skuSnapshot: product.sku,
      quantity: 2,
      unitPriceMinor: 1250,
      lineTotalMinor: 2500,
    });

    const replayResponse = await postCheckout(input);
    const replay = await replayResponse.json();
    expect(replayResponse.status).toBe(200);
    expect(replay).toMatchObject({ replayed: true, sale: { id: first.sale.id } });
    expect(await prisma.product.findUnique({ where: { id: product.id } })).toMatchObject({ stockQuantity: 2 });
    expect(await prisma.sale.count({ where: { checkoutRequestId: input.checkoutRequestId } })).toBe(1);

    await prisma.product.update({
      where: { id: product.id },
      data: { name: "Renamed after sale", nameAr: "تغيير الاسم", priceMinor: 1999 },
    });
    const invoiceResponse = await saleRoute.GET(request(`/api/sales/${first.sale.id}`), {
      params: Promise.resolve({ id: first.sale.id }),
    });
    const invoice = await invoiceResponse.json();
    expect(invoiceResponse.status).toBe(200);
    expect(invoice.sale.items[0]).toMatchObject({
      productNameSnapshot: product.name,
      productNameArSnapshot: product.nameAr,
      unitPriceMinor: 1250,
    });
  });

  it("records fixed discounts and card/other external collections without payment credentials", async () => {
    const cardProduct = await createProduct({ priceMinor: 1000, stockQuantity: 2, name: "Card item" });
    const cardInput = newCheckout(cardProduct, {
      discountType: "AMOUNT",
      discountValue: 100,
      paymentMethod: "CARD",
    });
    delete cardInput.amountReceivedMinor;
    const cardResponse = await postCheckout(cardInput);
    expect(cardResponse.status).toBe(201);
    const cardSale = (await cardResponse.json()).sale;
    expect(cardSale).toMatchObject({
      subtotalMinor: 1000,
      discountMinor: 100,
      totalMinor: 900,
      paidAmountMinor: 900,
      changeAmountMinor: 0,
      paymentMethod: "CARD",
    });

    const otherProduct = await createProduct({ priceMinor: 500, stockQuantity: 2, name: "Other item" });
    const otherInput = newCheckout(otherProduct, { paymentMethod: "OTHER" });
    delete otherInput.amountReceivedMinor;
    const otherResponse = await postCheckout(otherInput);
    expect(otherResponse.status).toBe(201);
    expect((await otherResponse.json()).sale).toMatchObject({
      totalMinor: 500,
      paidAmountMinor: 500,
      changeAmountMinor: 0,
      paymentMethod: "OTHER",
    });
  });

  it("rejects tampered totals, bad cash, invalid discounts, and insufficient stock without partial deductions", async () => {
    const first = await createProduct({ priceMinor: 900, stockQuantity: 3, name: "Rollback first" });
    const second = await createProduct({ priceMinor: 700, stockQuantity: 1, name: "Rollback second" });
    const base = newCheckout(first, {
      items: [
        { productId: first.id, quantity: 1, expectedPriceMinor: first.priceMinor },
        { productId: second.id, quantity: 2, expectedPriceMinor: second.priceMinor },
      ],
    });
    const shortStock = await postCheckout(base);
    expect(shortStock.status).toBe(409);
    expect((await shortStock.json()).error).toBe("insufficient_stock");
    expect(await prisma.product.findUnique({ where: { id: first.id } })).toMatchObject({ stockQuantity: 3 });
    expect(await prisma.product.findUnique({ where: { id: second.id } })).toMatchObject({ stockQuantity: 1 });
    expect(await prisma.sale.count({ where: { checkoutRequestId: base.checkoutRequestId } })).toBe(0);

    const tampered = newCheckout(first, { totalMinor: 1 });
    expect((await postCheckout(tampered)).status).toBe(400);

    const insufficientCash = newCheckout(first, { amountReceivedMinor: 899 });
    expect((await postCheckout(insufficientCash)).status).toBe(400);

    const invalidDiscount = newCheckout(first, {
      discountType: "AMOUNT",
      discountValue: 901,
    });
    expect((await postCheckout(invalidDiscount)).status).toBe(400);
    expect(await prisma.product.findUnique({ where: { id: first.id } })).toMatchObject({ stockQuantity: 3 });
  });

  it("requires cashier review after a price change and rejects inactive or missing products", async () => {
    const product = await createProduct({ priceMinor: 1000, stockQuantity: 3, name: "Changed price" });
    const changedPriceInput = newCheckout(product);
    await prisma.product.update({ where: { id: product.id }, data: { priceMinor: 1200 } });
    const changedPriceResponse = await postCheckout(changedPriceInput);
    expect(changedPriceResponse.status).toBe(409);
    expect(await changedPriceResponse.json()).toMatchObject({
      error: "price_changed",
      changedProducts: [{ expectedPriceMinor: 1000, currentPriceMinor: 1200 }],
    });
    expect(await prisma.product.findUnique({ where: { id: product.id } })).toMatchObject({ stockQuantity: 3 });

    const inactiveProduct = await createProduct({ name: "Inactive item" });
    await prisma.product.update({ where: { id: inactiveProduct.id }, data: { isActive: false } });
    const inactiveResponse = await postCheckout(newCheckout(inactiveProduct));
    expect(inactiveResponse.status).toBe(409);
    expect((await inactiveResponse.json()).error).toBe("inactive_product");

    const missingInput = newCheckout(product, {
      items: [{ productId: "missing-product-id", quantity: 1, expectedPriceMinor: 1000 }],
    });
    const missingResponse = await postCheckout(missingInput);
    expect(missingResponse.status).toBe(404);
    expect((await missingResponse.json()).error).toBe("product_not_found");
  });

  it("prevents overselling when independent checkouts race for the final unit", async () => {
    const product = await createProduct({ priceMinor: 800, stockQuantity: 1, name: "Concurrent item" });
    const first = newCheckout(product);
    const second = newCheckout(product);
    const responses = await Promise.all([postCheckout(first), postCheckout(second)]);
    const results = await Promise.all(responses.map(async (response) => ({
      status: response.status,
      body: await response.json(),
    })));

    expect(results.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(results.filter(({ status }) => status === 409)).toHaveLength(1);
    expect(await prisma.product.findUnique({ where: { id: product.id } })).toMatchObject({ stockQuantity: 0 });
    expect(await prisma.sale.count({
      where: { checkoutRequestId: { in: [first.checkoutRequestId, second.checkoutRequestId] } },
    })).toBe(1);
  });

  it("filters and paginates history and returns database-derived dashboard totals", async () => {
    const product = await createProduct({ priceMinor: 1500, stockQuantity: 5, name: "Report product" });
    const firstInput = newCheckout(product, { paymentMethod: "CASH" });
    const firstResponse = await postCheckout(firstInput);
    expect(firstResponse.status).toBe(201);
    const firstSale = (await firstResponse.json()).sale;

    const secondInput = newCheckout(product, { paymentMethod: "CARD" });
    delete secondInput.amountReceivedMinor;
    const secondResponse = await postCheckout(secondInput);
    expect(secondResponse.status).toBe(201);
    const secondSale = (await secondResponse.json()).sale;
    const previousDateKey = getRecentBusinessDateKeys(new Date(), BUSINESS_TIME_ZONE, 2)[0];
    const previousDay = getBusinessDayRangeForKey(previousDateKey, BUSINESS_TIME_ZONE);
    await prisma.sale.update({
      where: { id: secondSale.id },
      data: { createdAt: new Date(previousDay.start.getTime() + 60_000) },
    });

    const dateKey = getBusinessDateKey(new Date(), BUSINESS_TIME_ZONE);
    const startDate = `${dateKey.slice(0, 4)}-${dateKey.slice(4, 6)}-${dateKey.slice(6, 8)}`;
    const historyResponse = await salesRoute.GET(request(
      `/api/sales?search=${encodeURIComponent(firstSale.invoiceNumber)}&startDate=${startDate}&endDate=${startDate}&paymentMethod=CASH&page=1&pageSize=1&sort=newest`,
    ));
    const history = await historyResponse.json();
    expect(historyResponse.status).toBe(200);
    expect(history).toMatchObject({ total: 1, page: 1, pageSize: 1, totalPages: 1 });
    expect(history.sales[0].invoiceNumber).toBe(firstSale.invoiceNumber);

    const badQuery = await salesRoute.GET(request("/api/sales?sort=unsafe"));
    expect(badQuery.status).toBe(400);

    const dashboardResponse = await dailyRoute.GET();
    const dashboard = await dashboardResponse.json();
    const day = new Date();
    const { start, end } = (await import("@/lib/business-time")).getBusinessDayRange(day, BUSINESS_TIME_ZONE);
    const [saleAggregate, itemAggregate] = await Promise.all([
      prisma.sale.aggregate({
        where: { createdAt: { gte: start, lt: end } },
        _count: { _all: true },
        _sum: { totalMinor: true, discountMinor: true },
      }),
      prisma.saleItem.aggregate({
        where: { sale: { is: { createdAt: { gte: start, lt: end } } } },
        _sum: { quantity: true },
      }),
    ]);
    expect(dashboardResponse.status).toBe(200);
    expect(dashboard.stats).toMatchObject({
      revenueMinor: saleAggregate._sum.totalMinor ?? 0,
      salesCount: saleAggregate._count._all,
      itemsSold: itemAggregate._sum.quantity ?? 0,
      discountsMinor: saleAggregate._sum.discountMinor ?? 0,
    });
    expect(dashboard.salesByDay).toHaveLength(7);
    expect(dashboard.salesByDay.at(-1).dateKey).toBe(dateKey);
    expect(dashboard.recentSales.map(({ id }) => id)).toContain(firstSale.id);
    expect(dashboard.recentSales.map(({ id }) => id)).toContain(secondSale.id);
    expect(dashboard.recentSales.find(({ id }) => id === secondSale.id).createdAt).toBe(
      new Date(previousDay.start.getTime() + 60_000).toISOString(),
    );
  });
});
