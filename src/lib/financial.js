import { MAX_MINOR_UNITS } from "@/lib/currency";

const arabicDigits = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

export function parsePercentageBasisPoints(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const normalized = String(value)
    .trim()
    .replace(/[٠-٩۰-۹]/g, (digit) => arabicDigits[digit])
    .replace("٫", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  const basisPoints = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(basisPoints) && basisPoints <= 10_000 ? basisPoints : null;
}

export function calculateCartTotals(items, discount = { type: "NONE", value: 0 }) {
  if (!Array.isArray(items)) throw new TypeError("Cart items must be an array.");
  let subtotalMinor = 0;
  let totalQuantity = 0;
  const productIds = new Set();

  const lineItems = items.map((item) => {
    const { productId, unitPriceMinor, quantity } = item;
    if (
      typeof productId !== "string" ||
      !productId ||
      !Number.isSafeInteger(unitPriceMinor) ||
      unitPriceMinor < 0 ||
      unitPriceMinor > MAX_MINOR_UNITS ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      unitPriceMinor > Math.floor(MAX_MINOR_UNITS / quantity)
    ) {
      throw new RangeError("Cart line exceeds supported safe integer limits.");
    }

    const lineTotalMinor = unitPriceMinor * quantity;
    if (subtotalMinor > MAX_MINOR_UNITS - lineTotalMinor) {
      throw new RangeError("Cart subtotal exceeds supported safe integer limits.");
    }
    subtotalMinor += lineTotalMinor;
    totalQuantity += quantity;
    productIds.add(productId);
    if (!Number.isSafeInteger(totalQuantity)) {
      throw new RangeError("Cart quantity exceeds supported safe integer limits.");
    }
    return { ...item, lineTotalMinor };
  });

  let discountMinor = 0;
  if (discount.type === "AMOUNT") {
    if (
      !Number.isSafeInteger(discount.value) ||
      discount.value < 0 ||
      discount.value > subtotalMinor
    ) {
      throw new RangeError("Fixed discount must be between zero and the subtotal.");
    }
    discountMinor = discount.value;
  } else if (discount.type === "PERCENTAGE") {
    if (!Number.isSafeInteger(discount.value) || discount.value < 0 || discount.value > 10_000) {
      throw new RangeError("Percentage discount must be between zero and 100 percent.");
    }
    discountMinor = Math.floor((subtotalMinor * discount.value + 5_000) / 10_000);
  } else if (discount.type !== "NONE" || (discount.value ?? 0) !== 0) {
    throw new RangeError("Discount type or value is invalid.");
  }

  return {
    items: lineItems,
    subtotalMinor,
    discountMinor,
    grandTotalMinor: subtotalMinor - discountMinor,
    distinctProducts: productIds.size,
    totalQuantity,
  };
}
