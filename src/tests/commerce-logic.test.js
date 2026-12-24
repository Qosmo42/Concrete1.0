import { describe, expect, it } from "vitest";
import { cartReducer } from "@/context/cart-context";
import { MAX_MINOR_UNITS } from "@/lib/currency";
import { calculateCartTotals, parsePercentageBasisPoints } from "@/lib/financial";
import { validateProductInput } from "@/lib/product-validation";

const validProduct = {
  name: "Desk lamp",
  nameAr: "مصباح مكتب",
  sku: "lamp-01",
  barcode: null,
  description: null,
  categoryId: "category-1",
  priceMinor: 1250,
  stockQuantity: 4,
};

const cartProduct = {
  productId: "product-1",
  name: "Desk lamp",
  nameAr: "مصباح مكتب",
  sku: "LAMP-01",
  unitPriceMinor: 1250,
  availableStock: 2,
  isActive: true,
};

describe("product input validation", () => {
  it("normalizes names and SKU and permits empty optional fields", () => {
    const result = validateProductInput({ ...validProduct, sku: " lamp-01 ", barcode: "" });
    expect(result.errors).toEqual({});
    expect(result.data.sku).toBe("LAMP-01");
    expect(result.data.barcode).toBeNull();
  });

  it("rejects missing names, invalid prices, fractional stock, and unknown fields", () => {
    expect(validateProductInput({ ...validProduct, name: " " }).errors.name).toBe("required");
    expect(validateProductInput({ ...validProduct, priceMinor: 0 }).errors.priceMinor).toBe("invalid_price");
    expect(validateProductInput({ ...validProduct, stockQuantity: 1.5 }).errors.stockQuantity).toBe("invalid_quantity");
    expect(validateProductInput({ ...validProduct, isDeleted: true }).errors.isDeleted).toBe("unknown_field");
  });

  it("allows partial updates but rejects empty updates", () => {
    expect(validateProductInput({ stockQuantity: 0 }, { partial: true }).data).toEqual({ stockQuantity: 0 });
    expect(validateProductInput({}, { partial: true }).errors.form).toBe("empty_update");
  });
});

describe("cart reducer", () => {
  it("merges duplicates, respects stock, changes quantities, removes and clears", () => {
    let state = { items: [] };
    state = cartReducer(state, { type: "ADD_PRODUCT", product: cartProduct });
    state = cartReducer(state, { type: "ADD_PRODUCT", product: cartProduct });
    state = cartReducer(state, { type: "ADD_PRODUCT", product: cartProduct });
    expect(state.items[0].quantity).toBe(2);

    state = cartReducer(state, { type: "INCREASE", productId: "product-1" });
    expect(state.items[0].quantity).toBe(2);
    state = cartReducer(state, { type: "SET_QUANTITY", productId: "product-1", quantity: 0 });
    expect(state.items[0].quantity).toBe(2);
    state = cartReducer(state, { type: "DECREASE", productId: "product-1" });
    expect(state.items[0].quantity).toBe(1);
    state = cartReducer(state, { type: "REMOVE_PRODUCT", productId: "product-1" });
    expect(state.items).toHaveLength(0);
    state = cartReducer(state, { type: "ADD_PRODUCT", product: cartProduct });
    state = cartReducer(state, { type: "CLEAR" });
    expect(state.items).toHaveLength(0);
  });

  it("clamps quantities after stock changes and rejects unsafe cart totals", () => {
    let state = { items: [] };
    state = cartReducer(state, { type: "ADD_PRODUCT", product: cartProduct });
    state = cartReducer(state, { type: "SET_QUANTITY", productId: "product-1", quantity: 2 });
    state = cartReducer(state, {
      type: "RECONCILE_STOCK",
      products: [{ id: "product-1", isActive: true, stockQuantity: 1, priceMinor: 1500 }],
    });
    expect(state.items[0]).toMatchObject({ quantity: 1, availableStock: 1, unitPriceMinor: 1500 });

    const expensive = { ...cartProduct, productId: "expensive", unitPriceMinor: MAX_MINOR_UNITS, availableStock: 2 };
    state = cartReducer(state, { type: "CLEAR" });
    state = cartReducer(state, { type: "ADD_PRODUCT", product: expensive });
    const unchanged = cartReducer(state, { type: "INCREASE", productId: "expensive" });
    expect(unchanged.items[0].quantity).toBe(1);
  });
});

describe("safe cart financial calculations", () => {
  const items = [
    { productId: "a", unitPriceMinor: 199, quantity: 2 },
    { productId: "b", unitPriceMinor: 305, quantity: 1 },
  ];

  it("calculates line totals, subtotal, fixed discount, distinct products and quantities", () => {
    const result = calculateCartTotals(items, { type: "AMOUNT", value: 100 });
    expect(result.items.map((item) => item.lineTotalMinor)).toEqual([398, 305]);
    expect(result).toMatchObject({
      subtotalMinor: 703,
      discountMinor: 100,
      grandTotalMinor: 603,
      distinctProducts: 2,
      totalQuantity: 3,
    });
  });

  it("uses integer basis points and rounds percentage discounts half up", () => {
    expect(parsePercentageBasisPoints("12.34")).toBe(1234);
    expect(parsePercentageBasisPoints("١٢٫٥")).toBe(1250);
    expect(parsePercentageBasisPoints("100.01")).toBeNull();
    expect(calculateCartTotals([{ productId: "half-cent", unitPriceMinor: 3, quantity: 1 }], { type: "PERCENTAGE", value: 5000 }).discountMinor).toBe(2);
    expect(calculateCartTotals(items, { type: "PERCENTAGE", value: 10_000 }).grandTotalMinor).toBe(0);
  });

  it("rejects out-of-range discounts, empty-cart discounts, and unsafe calculations", () => {
    expect(() => calculateCartTotals(items, { type: "AMOUNT", value: 704 })).toThrow(RangeError);
    expect(() => calculateCartTotals(items, { type: "PERCENTAGE", value: 10_001 })).toThrow(RangeError);
    expect(() => calculateCartTotals([{ productId: "overflow", unitPriceMinor: MAX_MINOR_UNITS, quantity: 2 }])).toThrow(RangeError);
    expect(calculateCartTotals([])).toMatchObject({ subtotalMinor: 0, grandTotalMinor: 0, totalQuantity: 0 });
  });
});
