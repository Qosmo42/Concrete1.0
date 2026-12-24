import { prisma } from "@/server/db";
import { handleProductApiError, json, readJsonBody, validationError } from "@/server/api-response";
import { validateProductInput } from "@/lib/product-validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SORT_FIELDS = new Set(["createdAt", "name", "priceMinor", "stockQuantity", "sku"]);

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim();
  const categoryId = (searchParams.get("categoryId") ?? "").trim();
  const status = searchParams.get("status") ?? "active";
  const sort = searchParams.get("sort") ?? "createdAt";
  const direction = searchParams.get("direction") ?? "desc";
  const limitValue = Number(searchParams.get("limit") ?? 250);

  if (
    search.length > 100 ||
    categoryId.length > 64 ||
    !["active", "inactive", "all"].includes(status) ||
    !SORT_FIELDS.has(sort) ||
    !["asc", "desc"].includes(direction) ||
    !Number.isInteger(limitValue) ||
    limitValue < 1 ||
    limitValue > 250
  ) {
    return validationError({ query: "invalid_query" });
  }

  const where = {
    ...(status === "all" ? {} : { isActive: status === "active" }),
    ...(categoryId ? { categoryId } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { nameAr: { contains: search, mode: "insensitive" } },
            { sku: { contains: search, mode: "insensitive" } },
            { barcode: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  try {
    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: { category: { select: { id: true, name: true, nameAr: true } } },
        orderBy: { [sort]: direction },
        take: limitValue,
      }),
      prisma.product.count({ where }),
    ]);
    return json({ products, total });
  } catch (error) {
    return handleProductApiError(error, "product list");
  }
}

export async function POST(request) {
  const { body, error } = await readJsonBody(request);
  if (error) return json({ error }, 400);

  const result = validateProductInput(body);
  if (result.errors && Object.keys(result.errors).length) return validationError(result.errors);

  try {
    const category = await prisma.category.findUnique({ where: { id: result.data.categoryId } });
    if (!category) return json({ error: "invalid_category" }, 400);

    const product = await prisma.product.create({
      data: {
        ...result.data,
        stockQuantity: result.data.stockQuantity ?? 0,
        isActive: result.data.isActive ?? true,
        barcode: result.data.barcode ?? null,
        description: result.data.description ?? null,
      },
      include: { category: { select: { id: true, name: true, nameAr: true } } },
    });
    return json({ product }, 201);
  } catch (error) {
    return handleProductApiError(error, "product creation");
  }
}
