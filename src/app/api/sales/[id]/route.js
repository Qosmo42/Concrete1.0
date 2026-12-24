import { BUSINESS_TIME_ZONE } from "@/config/business-time";
import { json } from "@/server/api-response";
import { prisma } from "@/server/db";
import { salesErrorResponse } from "@/server/sales-api-response";
import { serializeSale } from "@/server/sales-serialization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const { id } = await params;
  if (typeof id !== "string" || id.length < 1 || id.length > 64) {
    return json({ error: "not_found" }, 404);
  }
  try {
    const sale = await prisma.sale.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { id: "asc" },
          select: {
            id: true,
            productId: true,
            productNameSnapshot: true,
            productNameArSnapshot: true,
            skuSnapshot: true,
            quantity: true,
            unitPriceMinor: true,
            lineTotalMinor: true,
          },
        },
      },
    });
    if (!sale) return json({ error: "not_found" }, 404);
    return json({ sale: serializeSale(sale), timeZone: BUSINESS_TIME_ZONE });
  } catch (error) {
    return salesErrorResponse(error, "invoice lookup");
  }
}
