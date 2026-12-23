import { describe, expect, it } from "vitest";
import {
  registerSchema,
  loginSchema,
} from "@/lib/validation/auth";

const validRegistration = {
  name: "Test Student",
  email: "student@campusmart.test",
  role: "BUYER",
  password: "Campus123!",
  confirmPassword: "Campus123!",
};

describe("Registration validation", () => {
  it("accepts valid buyer registration", () => {
    const result = registerSchema.safeParse(validRegistration);

    expect(result.success).toBe(true);
  });

  it("accepts valid vendor registration", () => {
    const result = registerSchema.safeParse({
      ...validRegistration,
      role: "VENDOR",
    });

    expect(result.success).toBe(true);
  });

  it("rejects unauthorized admin registration", () => {
    const result = registerSchema.safeParse({
      ...validRegistration,
      role: "ADMIN",
    });

    expect(result.success).toBe(false);
  });

  it("rejects an invalid email address", () => {
    const result = registerSchema.safeParse({
      ...validRegistration,
      email: "invalid-email",
    });

    expect(result.success).toBe(false);
  });

  it("rejects an empty name", () => {
    const result = registerSchema.safeParse({
      ...validRegistration,
      name: "",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a name shorter than two characters", () => {
    const result = registerSchema.safeParse({
      ...validRegistration,
      name: "A",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a password shorter than eight characters", () => {
    const result = registerSchema.safeParse({
      ...validRegistration,
      password: "1234567",
      confirmPassword: "1234567",
    });

    expect(result.success).toBe(false);
  });

  it("accepts a password containing exactly eight characters", () => {
    const result = registerSchema.safeParse({
      ...validRegistration,
      password: "12345678",
      confirmPassword: "12345678",
    });

    expect(result.success).toBe(true);
  });

  it("rejects mismatched passwords", () => {
    const result = registerSchema.safeParse({
      ...validRegistration,
      confirmPassword: "Different123!",
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: ["confirmPassword"],
            message: "Passwords do not match",
          }),
        ])
      );
    }
  });

  it("accepts a password containing exactly 72 ASCII bytes", () => {
    const password = "a".repeat(72);

    const result = registerSchema.safeParse({
      ...validRegistration,
      password,
      confirmPassword: password,
    });

    expect(result.success).toBe(true);
  });

  it("rejects a password longer than 72 characters", () => {
    const password = "a".repeat(73);

    const result = registerSchema.safeParse({
      ...validRegistration,
      password,
      confirmPassword: password,
    });

    expect(result.success).toBe(false);
  });

  it("rejects a multibyte password exceeding 72 bytes", () => {
    const password = "é".repeat(37);

    const result = registerSchema.safeParse({
      ...validRegistration,
      password,
      confirmPassword: password,
    });

    expect(result.success).toBe(false);
  });

  it("normalizes email and trims the name", () => {
    const result = registerSchema.parse({
      ...validRegistration,
      name: "  Test Student  ",
      email: "  STUDENT@CAMPUSMART.TEST  ",
    });

    expect(result.name).toBe("Test Student");
    expect(result.email).toBe("student@campusmart.test");
  });
});

describe("Login validation", () => {
  it("accepts valid login input", () => {
    const result = loginSchema.safeParse({
      email: "student@campusmart.test",
      password: "Campus123!",
    });

    expect(result.success).toBe(true);
  });

  it("rejects an invalid login email", () => {
    const result = loginSchema.safeParse({
      email: "invalid-email",
      password: "Campus123!",
    });

    expect(result.success).toBe(false);
  });

  it("rejects an empty login password", () => {
    const result = loginSchema.safeParse({
      email: "student@campusmart.test",
      password: "",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a login password exceeding 72 bytes", () => {
    const result = loginSchema.safeParse({
      email: "student@campusmart.test",
      password: "é".repeat(37),
    });

    expect(result.success).toBe(false);
  });

  it("normalizes the login email address", () => {
    const result = loginSchema.parse({
      email: "  STUDENT@CAMPUSMART.TEST  ",
      password: "Campus123!",
    });

    expect(result.email).toBe("student@campusmart.test");
  });
});