import { describe, expect, it } from "vitest";

describe("CampusMart testing environment", () => {
  it("runs the testing framework successfully", () => {
    expect(2 + 2).toBe(4);
  });

  it("supports TypeScript correctly", () => {
    const projectName: string = "CampusMart";

    expect(projectName).toBe("CampusMart");
  });
});