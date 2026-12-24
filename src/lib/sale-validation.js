import { MAX_MINOR_UNITS } from "@/lib/currency";

const requestFields = new Set([
  "items",
  "discountType",
  "discountValue",
  "paymentMethod",
  "amountReceivedMinor",
  "checkoutRequestId",
]);
const itemFields = new Set(["productId", "quantity", "expectedPriceMinor"]);
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validateCheckoutInput(body) {
  const errors = {};
  if (!isRecord(body)) return { errors: { form: "invalid_request" } };
  for (const key of Object.keys(body)) {
    if (!requestFields.has(key)) errors[key] = "unknown_field";
  }

  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) {
    errors.items = "invalid_items";
  }

  const items = [];
  const seen = new Set();
  if (Array.isArray(body.items)) {
    body.items.forEach((item, index) => {
      if (!isRecord(item)) {
        errors[`items.${index}`] = "invalid_item";
        return;
      }
      for (const key of Object.keys(item)) {
        if (!itemFields.has(key)) errors[`items.${index}.${key}`] = "unknown_field";
      }
      if (typeof item.productId !== "string" || item.productId.length < 1 || item.productId.length > 64) {
        errors[`items.${index}.productId`] = "invalid_product_id";
      } else if (seen.has(item.productId)) {
        errors[`items.${index}.productId`] = "duplicate_product";
      } else {
        seen.add(item.productId);
      }
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_MINOR_UNITS) {
        errors[`items.${index}.quantity`] = "invalid_quantity";
      }
      if (
        !Number.isSafeInteger(item.expectedPriceMinor) ||
        item.expectedPriceMinor < 0 ||
        item.expectedPriceMinor > MAX_MINOR_UNITS
      ) {
        errors[`items.${index}.expectedPriceMinor`] = "invalid_price";
      }
      if (
        typeof item.productId === "string" &&
        Number.isSafeInteger(item.quantity) &&
        Number.isSafeInteger(item.expectedPriceMinor)
      ) {
        items.push({
          productId: item.productId,
          quantity: item.quantity,
          expectedPriceMinor: item.expectedPriceMinor,
        });
      }
    });
  }

  if (!["NONE", "AMOUNT", "PERCENTAGE"].includes(body.discountType)) {
    errors.discountType = "invalid_discount";
  }
  if (!Number.isSafeInteger(body.discountValue) || body.discountValue < 0 || body.discountValue > MAX_MINOR_UNITS) {
    errors.discountValue = "invalid_discount";
  } else if (body.discountType === "PERCENTAGE" && body.discountValue > 10_000) {
    errors.discountValue = "invalid_discount";
  } else if (body.discountType === "NONE" && body.discountValue !== 0) {
    errors.discountValue = "invalid_discount";
  }

  if (!["CASH", "CARD", "OTHER"].includes(body.paymentMethod)) {
    errors.paymentMethod = "invalid_payment_method";
  }
  if (body.paymentMethod === "CASH") {
    if (
      !Number.isSafeInteger(body.amountReceivedMinor) ||
      body.amountReceivedMinor < 0 ||
      body.amountReceivedMinor > MAX_MINOR_UNITS
    ) {
      errors.amountReceivedMinor = "invalid_amount_received";
    }
  } else if (Object.hasOwn(body, "amountReceivedMinor")) {
    errors.amountReceivedMinor = "unexpected_amount_received";
  }

  if (typeof body.checkoutRequestId !== "string" || !requestIdPattern.test(body.checkoutRequestId)) {
    errors.checkoutRequestId = "invalid_request_id";
  }

  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    data: {
      items,
      discountType: body.discountType,
      discountValue: body.discountValue,
      paymentMethod: body.paymentMethod,
      ...(body.paymentMethod === "CASH" ? { amountReceivedMinor: body.amountReceivedMinor } : {}),
      checkoutRequestId: body.checkoutRequestId,
    },
  };
}
