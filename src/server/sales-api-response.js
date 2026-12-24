import { Prisma } from "@prisma/client";
import { json } from "@/server/api-response";

export class SalesApiError extends Error {
  constructor(code, status = 400, details = {}) {
    super(code);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function salesErrorResponse(error, operation) {
  if (error instanceof SalesApiError) {
    return json({ error: error.code, ...error.details }, error.status);
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025") return json({ error: "not_found" }, 404);
    if (error.code === "P2002") return json({ error: "duplicate_request" }, 409);
    if (["P1000", "P1001", "P1002", "P2024"].includes(error.code)) {
      return json({ error: "database_unavailable" }, 503);
    }
  }

  if (
    error instanceof Prisma.PrismaClientInitializationError &&
    ["P1000", "P1001", "P1002"].includes(error.errorCode)
  ) {
    return json({ error: "database_unavailable" }, 503);
  }

  console.error(`Noqta ${operation} failed.`, error);
  return json({ error: "internal_error" }, 500);
}
