import { describe, expect, it } from "vitest";
import { validateCheckoutInput } from "@/lib/sale-validation";

const validCashCheckout = {
  items: [{ productId: "product-1", quantity: 2, expectedPriceMinor: 1250 }],
  discountType: "PERCENTAGE",
  discountValue: 1250,
  paymentMethod: "CASH",
  amountReceivedMinor: 2500,
  checkoutRequestId: "123e4567-e89b-42d3-a456-426614174000",
};

describe("checkout request validation", () => {
  it("accepts only validated identifiers, quantities, expected prices, discounts, and payment inputs", () => {
    const result = validateCheckoutInput(validCashCheckout);
    expect(result.errors).toEqual({});
    expect(result.data).toEqual(validCashCheckout);
  });

  it("rejects client totals, invalid quantities, and duplicate product IDs", () => {
    expect(validateCheckoutInput({ ...validCashCheckout, totalMinor: 1 }).errors.totalMinor).toBe("unknown_field");
    expect(validateCheckoutInput({
      ...validCashCheckout,
      items: [
        { productId: "product-1", quantity: 1.5, expectedPriceMinor: 1250 },
        { productId: "product-1", quantity: 1, expectedPriceMinor: 1250 },
      ],
    }).errors["items.0.quantity"]).toBe("invalid_quantity");
    expect(validateCheckoutInput({
      ...validCashCheckout,
      items: [
        { productId: "product-1", quantity: 1, expectedPriceMinor: 1250 },
        { productId: "product-1", quantity: 1, expectedPriceMinor: 1250 },
      ],
    }).errors["items.1.productId"]).toBe("duplicate_product");
  });

  it("accepts external card collection without an amount and rejects card credentials", () => {
    const card = { ...validCashCheckout, paymentMethod: "CARD" };
    delete card.amountReceivedMinor;
    expect(validateCheckoutInput(card).errors).toEqual({});
    expect(validateCheckoutInput({ ...card, cardNumber: "4111111111111111" }).errors.cardNumber).toBe("unknown_field");
    expect(validateCheckoutInput({ ...card, amountReceivedMinor: 100 }).errors.amountReceivedMinor).toBe("unexpected_amount_received");
  });
});
