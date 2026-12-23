import { describe, expect, it } from "vitest";
import {
  productSchema,
  updateProductSchema,
} from "@/lib/validation/product";

const validProduct = {
  vendorId: "11111111-1111-4111-8111-111111111111",
  categoryId: "22222222-2222-4222-8222-222222222222",
  title: "Wireless Mouse",
  description: "A comfortable wireless mouse for students.",
  price: "1500.50",
  stock: "25",
  status: "PUBLISHED",
};

const validUpdate = {
  categoryId: validProduct.categoryId,
  title: validProduct.title,
  description: validProduct.description,
  price: validProduct.price,
  stock: validProduct.stock,
  status: validProduct.status,
  productId: "33333333-3333-4333-8333-333333333333",
  expectedUpdatedAt: "2026-12-20T10:00:00.000Z",
};

describe("Product creation validation", () => {
  it("accepts a valid published product", () => {
    expect(
      productSchema.safeParse(validProduct).success
    ).toBe(true);
  });

  it("accepts a draft product", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        status: "DRAFT",
      }).success
    ).toBe(true);
  });

  it("rejects an invalid vendor UUID", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        vendorId: "invalid-vendor",
      }).success
    ).toBe(false);
  });

  it("rejects an invalid category UUID", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        categoryId: "invalid-category",
      }).success
    ).toBe(false);
  });

  it("rejects a title shorter than three characters", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        title: "AB",
      }).success
    ).toBe(false);
  });

  it("rejects a title longer than 150 characters", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        title: "A".repeat(151),
      }).success
    ).toBe(false);
  });

  it("rejects a description shorter than ten characters", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        description: "Short",
      }).success
    ).toBe(false);
  });

  it("rejects a description longer than 5000 characters", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        description: "A".repeat(5001),
      }).success
    ).toBe(false);
  });

  it("trims the product title and description", () => {
    const result = productSchema.parse({
      ...validProduct,
      title: "  Wireless Mouse  ",
      description: "  A comfortable wireless mouse.  ",
    });

    expect(result.title).toBe("Wireless Mouse");
    expect(result.description).toBe(
      "A comfortable wireless mouse."
    );
  });

  it("converts a decimal price into integer cents", () => {
    const result = productSchema.parse(validProduct);

    expect(result.price).toBe(150050);
  });

  it("accepts the minimum price of one cent", () => {
    const result = productSchema.parse({
      ...validProduct,
      price: "0.01",
    });

    expect(result.price).toBe(1);
  });

  it("rejects a zero price", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        price: "0",
      }).success
    ).toBe(false);
  });

  it("rejects a negative price", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        price: "-100",
      }).success
    ).toBe(false);
  });

  it("rejects prices with more than two decimal places", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        price: "1500.555",
      }).success
    ).toBe(false);
  });

  it("rejects a price exceeding the database integer limit", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        price: "21474836.48",
      }).success
    ).toBe(false);
  });

  it("converts stock from a string into an integer", () => {
    const result = productSchema.parse(validProduct);

    expect(result.stock).toBe(25);
  });

  it("accepts zero stock", () => {
    const result = productSchema.parse({
      ...validProduct,
      stock: "0",
    });

    expect(result.stock).toBe(0);
  });

  it("rejects negative stock", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        stock: "-1",
      }).success
    ).toBe(false);
  });

  it("rejects fractional stock", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        stock: "2.5",
      }).success
    ).toBe(false);
  });

  it("accepts the maximum stock of 100000", () => {
    const result = productSchema.parse({
      ...validProduct,
      stock: "100000",
    });

    expect(result.stock).toBe(100000);
  });

  it("rejects stock exceeding 100000", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        stock: "100001",
      }).success
    ).toBe(false);
  });

  it("rejects archived status during product creation", () => {
    expect(
      productSchema.safeParse({
        ...validProduct,
        status: "ARCHIVED",
      }).success
    ).toBe(false);
  });
});

describe("Product update validation", () => {
  it("accepts a valid product update without vendorId", () => {
    expect(
      updateProductSchema.safeParse(validUpdate).success
    ).toBe(true);
  });

  it("accepts archived status during product updates", () => {
    expect(
      updateProductSchema.safeParse({
        ...validUpdate,
        status: "ARCHIVED",
      }).success
    ).toBe(true);
  });

  it("rejects an invalid product UUID", () => {
    expect(
      updateProductSchema.safeParse({
        ...validUpdate,
        productId: "invalid-product",
      }).success
    ).toBe(false);
  });

  it("rejects an invalid optimistic concurrency timestamp", () => {
    expect(
      updateProductSchema.safeParse({
        ...validUpdate,
        expectedUpdatedAt: "invalid-date",
      }).success
    ).toBe(false);
  });
});