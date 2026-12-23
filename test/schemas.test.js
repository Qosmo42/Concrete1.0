import test from "node:test";
import assert from "node:assert/strict";
import { batchSchema, browseSchema, orderSchema, registerSchema, reviewSchema } from "../src/utils/schemas.js";
import { DISTRICTS, isValidDistrict } from "../src/utils/districts.js";
import { SORT_OPTIONS } from "../src/modules/batch/batch.service.js";

const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
const objectId = "507f1f77bcf86cd799439011";

test("browse defaults enforce the assignment's nine-card page size", () => {
  const parsed = browseSchema.parse({});
  assert.equal(parsed.limit, 9);
  assert.equal(parsed.page, 1);
  assert.equal(parsed.sort, "newest");
  assert.equal(parsed.search, "");
});

test("browse rejects unknown sort keys and invalid categories", () => {
  assert.throws(() => browseSchema.parse({ sort: "random" }));
  assert.throws(() => browseSchema.parse({ category: "Fruit," }));
});

test("batch schema requires a future harvest date and whole kilograms", () => {
  const valid = {
    cropId: objectId,
    title: "Ripe Himsagar mangoes",
    district: "Gazipur",
    harvestDate: future,
    totalKg: 200,
    pricePerKg: 120,
    minOrderKg: 5,
    deliveryCharge: 40,
  };

  assert.equal(batchSchema.parse(valid).totalKg, 200);
  assert.throws(() => batchSchema.parse({ ...valid, harvestDate: "2020-01-01T00:00:00.000Z" }));
  assert.throws(() => batchSchema.parse({ ...valid, totalKg: 10.5 }));
  assert.throws(() => batchSchema.parse({ ...valid, district: "Atlantis" }));
});

test("order schema validates district and delivery details", () => {
  const order = {
    batchId: objectId,
    quantityKg: 3,
    buyerPhone: "01711111111",
    deliveryDistrict: "Dhaka",
    deliveryAddress: "12 Green Road, Dhaka",
  };

  assert.equal(orderSchema.parse(order).quantityKg, 3);
  assert.throws(() => orderSchema.parse({ ...order, deliveryDistrict: "Nowhere" }));
  assert.throws(() => orderSchema.parse({ ...order, quantityKg: 0 }));
});

test("registration rejects weak passwords", () => {
  const account = {
    name: "Test Buyer",
    email: "buyer@example.test",
    password: "lowercase",
    phone: "01711111111",
    district: "Dhaka",
  };

  assert.throws(() => registerSchema.parse(account));
  assert.equal(registerSchema.parse({ ...account, password: "Strong@123" }).role, undefined);
});

test("review ratings stay within one to five stars", () => {
  assert.equal(reviewSchema.parse({ rating: 5 }).comment, "");
  assert.throws(() => reviewSchema.parse({ rating: 6 }));
  assert.throws(() => reviewSchema.parse({ rating: 1.5 }));
});

test("district helper mirrors the 64 official districts", () => {
  assert.equal(DISTRICTS.length, 64);
  assert.equal(isValidDistrict("Dhaka"), true);
  assert.equal(isValidDistrict("Atlantis"), false);
});

test("only documented sort options can reach the database", () => {
  assert.deepEqual(Object.keys(SORT_OPTIONS).sort(), ["harvest-asc", "newest", "price-asc", "price-desc"]);
});
