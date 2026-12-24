import { prisma } from "@/server/db";
import { handleProductApiError, json, readJsonBody, validationError } from "@/server/api-response";
import { validateProductInput } from "@/lib/product-validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const { id } = await params;
  try {
    const product = await prisma.product.findUnique({
      where: { id },
      include: { category: { select: { id: true, name: true, nameAr: true } } },
    });
    if (!product) return json({ error: "not_found" }, 404);
    return json({ product });
  } catch (error) {
    return handleProductApiError(error, "product details");
  }
}

export async function PATCH(request, { params }) {
  const { id } = await params;
  const { body, error } = await readJsonBody(request);
  if (error) return json({ error }, 400);

  const result = validateProductInput(body, { partial: true });
  if (result.errors && Object.keys(result.errors).length) return validationError(result.errors);

  try {
    if (result.data.categoryId) {
      const category = await prisma.category.findUnique({ where: { id: result.data.categoryId } });
      if (!category) return json({ error: "invalid_category" }, 400);
    }

    const product = await prisma.product.update({
      where: { id },
      data: result.data,
      include: { category: { select: { id: true, name: true, nameAr: true } } },
    });
    return json({ product });
  } catch (error) {
    return handleProductApiError(error, "product update");
  }
}

export async function DELETE(_request, { params }) {
  const { id } = await params;
  try {
    const product = await prisma.product.update({
      where: { id },
      data: { isActive: false },
      include: { category: { select: { id: true, name: true, nameAr: true } } },
    });
    return json({ product });
  } catch (error) {
    return handleProductApiError(error, "product deactivation");
  }
}
