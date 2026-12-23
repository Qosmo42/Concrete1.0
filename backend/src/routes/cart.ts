import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/errorHandler";
import { AppError, sendSuccess } from "../utils/response";

const router = Router();

const addCartItemSchema = z.object({
  productId: z.string().min(1, "productId is required"),
  quantity: z.number().int().min(1).max(99).default(1),
});

const updateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(99),
});

async function buildCartResponse(userId: string) {
  const items = await prisma.cartItem.findMany({
    where: { userId },
    include: { product: true },
    orderBy: { createdAt: "asc" },
  });

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = Number(
    items.reduce((sum, item) => sum + item.quantity * item.product.price, 0).toFixed(2)
  );

  return { items, itemCount, subtotal };
}

router.use(requireAuth);

router.get("/", async (req, res, next) => {
  try {
    const cart = await buildCartResponse(req.user!.id);
    return sendSuccess(res, cart, "Cart retrieved");
  } catch (err) {
    return next(err);
  }
});

router.post("/items", validateBody(addCartItemSchema), async (req, res, next) => {
  try {
    const { productId, quantity } = req.body as z.infer<typeof addCartItemSchema>;

    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product) {
      throw new AppError("Product not found", 404, "PRODUCT_NOT_FOUND");
    }

    const existing = await prisma.cartItem.findUnique({
      where: { userId_productId: { userId: req.user!.id, productId } },
    });

    const targetQty = (existing?.quantity ?? 0) + quantity;
    if (targetQty > product.stock) {
      throw new AppError(
        `Only ${product.stock} item(s) available in stock`,
        400,
        "INSUFFICIENT_STOCK"
      );
    }

    await prisma.cartItem.upsert({
      where: { userId_productId: { userId: req.user!.id, productId } },
      update: { quantity: targetQty },
      create: { userId: req.user!.id, productId, quantity },
    });

    const cart = await buildCartResponse(req.user!.id);
    return sendSuccess(res, cart, "Item added to cart", 201);
  } catch (err) {
    return next(err);
  }
});

router.patch(
  "/items/:itemId",
  validateBody(updateCartItemSchema),
  async (req, res, next) => {
    try {
      const { quantity } = req.body as z.infer<typeof updateCartItemSchema>;
      const existing = await prisma.cartItem.findFirst({
        where: { id: req.params.itemId, userId: req.user!.id },
        include: { product: true },
      });

      if (!existing) {
        throw new AppError("Cart item not found", 404, "CART_ITEM_NOT_FOUND");
      }

      if (quantity <= 0) {
        await prisma.cartItem.delete({ where: { id: existing.id } });
      } else {
        if (quantity > existing.product.stock) {
          throw new AppError(
            `Only ${existing.product.stock} item(s) available in stock`,
            400,
            "INSUFFICIENT_STOCK"
          );
        }
        await prisma.cartItem.update({
          where: { id: existing.id },
          data: { quantity },
        });
      }

      const cart = await buildCartResponse(req.user!.id);
      return sendSuccess(res, cart, "Cart updated");
    } catch (err) {
      return next(err);
    }
  }
);

router.delete("/items/:itemId", async (req, res, next) => {
  try {
    const existing = await prisma.cartItem.findFirst({
      where: { id: req.params.itemId, userId: req.user!.id },
    });
    if (!existing) {
      throw new AppError("Cart item not found", 404, "CART_ITEM_NOT_FOUND");
    }

    await prisma.cartItem.delete({ where: { id: existing.id } });
    const cart = await buildCartResponse(req.user!.id);
    return sendSuccess(res, cart, "Item removed from cart");
  } catch (err) {
    return next(err);
  }
});

export default router;
