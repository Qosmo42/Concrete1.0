import { prisma } from "@/server/db";
import { handleProductApiError, json } from "@/server/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const categories = await prisma.category.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, nameAr: true },
    });
    return json({ categories });
  } catch (error) {
    return handleProductApiError(error, "category list");
  }
}
