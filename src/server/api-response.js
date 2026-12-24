import { Prisma } from "@prisma/client";

export function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function validationError(errors) {
  return json({ error: "validation_error", fields: errors }, 400);
}

export async function readJsonBody(request) {
  try {
    return { body: await request.json(), error: null };
  } catch {
    return { body: null, error: "invalid_json" };
  }
}

export function handleProductApiError(error, operation) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      const target = Array.isArray(error.meta?.target) ? error.meta.target.join(" ") : "";
      if (target.includes("sku")) return json({ error: "duplicate_sku" }, 409);
      if (target.includes("barcode")) return json({ error: "duplicate_barcode" }, 409);
      return json({ error: "duplicate_value" }, 409);
    }
    if (error.code === "P2025") return json({ error: "not_found" }, 404);
    if (error.code === "P2003") return json({ error: "invalid_category" }, 400);
  }

  console.error(`Noqta ${operation} failed.`, error);
  return json({ error: "internal_error", message: "The request could not be completed." }, 500);
}
