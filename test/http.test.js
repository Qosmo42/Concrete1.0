import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { escapeRegex, formatBdt, sendData, toObjectId } from "../src/utils/http.js";
import { parseOrThrow, positiveNumber, isWholeNumber } from "../src/utils/validation.js";

test("escapeRegex neutralises user input before it reaches Mongo", () => {
  assert.equal(escapeRegex("mango.*"), "mango\\.\\*");
  assert.equal(escapeRegex("a+b(c)"), "a\\+b\\(c\\)");
});

test("sendData keeps every API response in the same envelope", () => {
  const res = {
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };

  sendData(res, [{ id: 1 }], "Loaded", 201);

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.payload, { success: true, message: "Loaded", data: [{ id: 1 }] });
});

test("toObjectId only accepts 24-character hex ids", () => {
  assert.equal(toObjectId("507f1f77bcf86cd799439011"), "507f1f77bcf86cd799439011");
  assert.equal(toObjectId("not-an-id"), null);
  assert.equal(toObjectId(), null);
});

test("parseOrThrow converts Zod issues into a 400 ApiError with field details", () => {
  assert.throws(
    () => parseOrThrow(z.object({ quantity: z.number().int().positive() }), { quantity: -2 }),
    (error) => error.statusCode === 400 && error.details[0].field === "quantity",
  );

  assert.deepEqual(parseOrThrow(z.object({ ok: z.boolean() }), { ok: true }), { ok: true });
});

test("numeric helpers reject empty, negative and fractional values", () => {
  assert.equal(positiveNumber("5"), true);
  assert.equal(positiveNumber("0"), false);
  assert.equal(isWholeNumber("3"), true);
  assert.equal(isWholeNumber("3.5"), false);
  assert.equal(isWholeNumber(""), false);
});

test("formatBdt uses Bangladeshi digit grouping", () => {
  assert.equal(formatBdt(12500), "BDT 12,500");
});
