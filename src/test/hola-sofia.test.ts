import { describe, expect, it } from "vitest";
import { sofiaLevel } from "@/lib/hola-sofia.server";
describe("Sofia level", () => {
  it("maps known levels and rejects unknown ones", () => {
    expect(sofiaLevel("Beginner")).toBe("beginner");
    expect(sofiaLevel("upper intermediate")).toBe("upper_intermediate");
    expect(sofiaLevel("expert")).toBeNull();
  });
});
