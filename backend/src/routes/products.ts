import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { requireAuth, requireRole } from "../middleware/auth";
import { validateBody } from "../middleware/errorHandler";
import { AppError, sendSuccess } from "../utils/response";

const router = Router();

const createProductSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(10).max(2000),
  price: z.number().positive(),
  category: z.string().trim().min(2).max(60),
  imageUrl: z
    .string()
    .url()
    .optional()
    .default("https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800&q=80"),
  stock: z.number().int().min(0).default(0),
  rating: z.number().min(0).max(5).optional().default(4.5),
});

const updateProductSchema = createProductSchema.partial();

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return `${base}-${Date.now().toString(36)}`;
}

router.get("/", async (req, res, next) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const category =
      typeof req.query.category === "string" ? req.query.category.trim() : "";
    const minPrice = req.query.minPrice ? Number(req.query.minPrice) : undefined;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
    const minRating = req.query.minRating ? Number(req.query.minRating) : undefined;
    const sort = typeof req.query.sort === "string" ? req.query.sort : "newest";
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));

    const where: Record<string, unknown> = {};

    if (search) {
      where.OR = [
        { title: { contains: search } },
        { description: { contains: search } },
        { category: { contains: search } },
      ];
    }
    if (category && category.toLowerCase() !== "all") {
      where.category = category;
    }
    if (!Number.isNaN(minPrice) && minPrice !== undefined) {
      where.price = { ...(where.price as object), gte: minPrice };
    }
    if (!Number.isNaN(maxPrice) && maxPrice !== undefined) {
      where.price = { ...(where.price as object), lte: maxPrice };
    }
    if (!Number.isNaN(minRating) && minRating !== undefined) {
      where.rating = { gte: minRating };
    }

    let orderBy: Record<string, "asc" | "desc"> = { createdAt: "desc" };
    if (sort === "price_asc") orderBy = { price: "asc" };
    else if (sort === "price_desc") orderBy = { price: "desc" };
    else if (sort === "rating_desc") orderBy = { rating: "desc" };

    const [items, total, categoryRows] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          seller: { select: { id: true, name: true, email: true } },
        },
      }),
      prisma.product.count({ where }),
      prisma.product.findMany({
        select: { category: true },
        distinct: ["category"],
        orderBy: { category: "asc" },
      }),
    ]);

    return sendSuccess(
      res,
      {
        items,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        categories: categoryRows.map((c) => c.category),
      },
      "Products retrieved"
    );
  } catch (err) {
    return next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: {
        seller: { select: { id: true, name: true, email: true } },
      },
    });
    if (!product) {
      throw new AppError("Product not found", 404, "PRODUCT_NOT_FOUND");
    }
    return sendSuccess(res, product, "Product retrieved");
  } catch (err) {
    return next(err);
  }
});

router.post(
  "/",
  requireAuth,
  requireRole("SELLER", "ADMIN"),
  validateBody(createProductSchema),
  async (req, res, next) => {
    try {
      const data = req.body as z.infer<typeof createProductSchema>;
      const product = await prisma.product.create({
        data: {
          ...data,
          slug: slugify(data.title),
          sellerId: req.user!.id,
        },
        include: {
          seller: { select: { id: true, name: true, email: true } },
        },
      });
      return sendSuccess(res, product, "Product created", 201);
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  "/:id",
  requireAuth,
  requireRole("SELLER", "ADMIN"),
  validateBody(updateProductSchema),
  async (req, res, next) => {
    try {
      const existing = await prisma.product.findUnique({
        where: { id: req.params.id },
      });
      if (!existing) {
        throw new AppError("Product not found", 404, "PRODUCT_NOT_FOUND");
      }
      if (req.user!.role !== "ADMIN" && existing.sellerId !== req.user!.id) {
        throw new AppError("You can only edit your own products", 403, "FORBIDDEN");
      }

      const data = req.body as z.infer<typeof updateProductSchema>;
      const updated = await prisma.product.update({
        where: { id: existing.id },
        data,
        include: {
          seller: { select: { id: true, name: true, email: true } },
        },
      });
      return sendSuccess(res, updated, "Product updated");
    } catch (err) {
      return next(err);
    }
  }
);

router.delete(
  "/:id",
  requireAuth,
  requireRole("SELLER", "ADMIN"),
  async (req, res, next) => {
    try {
      const existing = await prisma.product.findUnique({
        where: { id: req.params.id },
      });
      if (!existing) {
        throw new AppError("Product not found", 404, "PRODUCT_NOT_FOUND");
      }
      if (req.user!.role !== "ADMIN" && existing.sellerId !== req.user!.id) {
        throw new AppError("You can only delete your own products", 403, "FORBIDDEN");
      }

      await prisma.product.delete({ where: { id: existing.id } });
      return sendSuccess(res, { id: existing.id }, "Product deleted");
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
