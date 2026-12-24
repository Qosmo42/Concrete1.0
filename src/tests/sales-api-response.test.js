import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { salesErrorResponse } from "@/server/sales-api-response";

describe("sales API errors", () => {
  it("returns a safe service-unavailable response for database connection failures", async () => {
    const error = new Prisma.PrismaClientInitializationError(
      "Database connection details must not be exposed.",
      "6.19.1",
      "P1001",
    );
    const response = salesErrorResponse(error, "checkout");

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "database_unavailable" });
  });
});
