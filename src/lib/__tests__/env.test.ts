import { describe, it, expect } from "vitest";
import { validateEnv, assertValidEnv } from "../env";

describe("Environment Validation Helper", () => {
  const validProdEnv = {
    NODE_ENV: "production",
    NEXT_PUBLIC_APP_URL: "https://example.com",
    NEXT_PUBLIC_API_BASE_URL: "https://api.example.com",
    NEXT_PUBLIC_API_TIMEOUT: "15000",
    NEXT_PUBLIC_DEFAULT_LOCALE: "id",
    ENCRYPTION_KEY: "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6",
    SQIDS_ALPHABET: "abcdefghijklmnopqrstuvwxyz0123456789",
  };

  it("should pass with valid production configuration", () => {
    const result = validateEnv(validProdEnv);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("should reject placeholder ENCRYPTION_KEY in production", () => {
    const result = validateEnv({
      ...validProdEnv,
      ENCRYPTION_KEY: "12345678901234567890123456789012",
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("placeholder"))).toBe(true);
  });

  it("should warn instead of fail for placeholder ENCRYPTION_KEY in development", () => {
    const result = validateEnv({
      ...validProdEnv,
      NODE_ENV: "development",
      ENCRYPTION_KEY: "12345678901234567890123456789012",
    });
    expect(result.valid).toBe(true);
    expect(result.warnings.some((w) => w.includes("placeholder"))).toBe(true);
  });

  it("should reject invalid URLs, timeout, locale, and short SQIDS_ALPHABET", () => {
    const result = validateEnv({
      ...validProdEnv,
      NEXT_PUBLIC_APP_URL: "not-a-url",
      NEXT_PUBLIC_API_BASE_URL: "ftp://invalid",
      NEXT_PUBLIC_API_TIMEOUT: "-10",
      NEXT_PUBLIC_DEFAULT_LOCALE: "jp",
      SQIDS_ALPHABET: "aa",
    });
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBe(5);
  });

  it("should throw in assertValidEnv when errors are present", () => {
    expect(() =>
      assertValidEnv({
        ...validProdEnv,
        ENCRYPTION_KEY: "short",
      })
    ).toThrow("Invalid environment configuration");
  });
});
