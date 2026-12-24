import { MAX_MINOR_UNITS } from "@/lib/currency";

const MAX_STOCK_QUANTITY = 2_000_000_000;
const MAX_LENGTHS = Object.freeze({
  name: 120,
  nameAr: 120,
  sku: 64,
  barcode: 64,
  description: 1000,
  categoryId: 64,
});
const ALLOWED_FIELDS = new Set([
  "name",
  "nameAr",
  "sku",
  "barcode",
  "description",
  "categoryId",
  "priceMinor",
  "stockQuantity",
  "isActive",
]);
const REQUIRED_ON_CREATE = ["name", "nameAr", "sku", "categoryId", "priceMinor"];

function normalizeOptionalText(value) {
  if (value === null || typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed || null;
}

export function validateProductInput(input, { partial = false } = {}) {
  const errors = {};
  const data = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { data: null, errors: { form: "invalid_object" } };
  }

  for (const key of Object.keys(input)) {
    if (!ALLOWED_FIELDS.has(key)) errors[key] = "unknown_field";
  }

  const required = partial ? [] : REQUIRED_ON_CREATE;
  for (const key of required) {
    if (!Object.hasOwn(input, key)) errors[key] = "required";
  }
  if (partial && Object.keys(input).length === 0) errors.form = "empty_update";

  for (const field of ["name", "nameAr", "sku", "categoryId"]) {
    if (!Object.hasOwn(input, field)) continue;
    if (typeof input[field] !== "string") {
      errors[field] = "invalid_string";
      continue;
    }

    const value = input[field].trim();
    if (!value) {
      errors[field] = "required";
    } else if (value.length > MAX_LENGTHS[field]) {
      errors[field] = "too_long";
    } else {
      data[field] = field === "sku" ? value.toUpperCase() : value;
    }
  }

  if (Object.hasOwn(input, "barcode")) {
    const value = normalizeOptionalText(input.barcode);
    if (value === null || value === "") {
      data.barcode = null;
    } else if (typeof value !== "string") {
      errors.barcode = "invalid_string";
    } else if (value.length > MAX_LENGTHS.barcode) {
      errors.barcode = "too_long";
    } else {
      data.barcode = value;
    }
  }

  if (Object.hasOwn(input, "description")) {
    const value = normalizeOptionalText(input.description);
    if (value === null || value === "") {
      data.description = null;
    } else if (typeof value !== "string") {
      errors.description = "invalid_string";
    } else if (value.length > MAX_LENGTHS.description) {
      errors.description = "too_long";
    } else {
      data.description = value;
    }
  }

  if (Object.hasOwn(input, "priceMinor")) {
    const value = input.priceMinor;
    if (!Number.isSafeInteger(value) || value <= 0 || value > MAX_MINOR_UNITS) {
      errors.priceMinor = "invalid_price";
    } else {
      data.priceMinor = value;
    }
  }

  if (Object.hasOwn(input, "stockQuantity")) {
    const value = input.stockQuantity;
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_STOCK_QUANTITY) {
      errors.stockQuantity = "invalid_quantity";
    } else {
      data.stockQuantity = value;
    }
  }

  if (Object.hasOwn(input, "isActive")) {
    if (typeof input.isActive !== "boolean") {
      errors.isActive = "invalid_status";
    } else {
      data.isActive = input.isActive;
    }
  }

  return {
    data: Object.keys(errors).length ? null : data,
    errors,
  };
}

export const productLimits = Object.freeze({
  maxStockQuantity: MAX_STOCK_QUANTITY,
  maxLengths: MAX_LENGTHS,
});
