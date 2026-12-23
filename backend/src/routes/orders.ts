import crypto from "crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { requireAuth, requireRole } from "../middleware/auth";
import { validateBody } from "../middleware/errorHandler";
import { AppError, sendSuccess } from "../utils/response";

const router = Router();

const checkoutSchema = z.object({
  shippingName: z.string().trim().min(2).max(100),
  shippingAddress: z.string().trim().min(5).max(250),
  shippingCity: z.string().trim().min(2).max(100),
  shippingPostalCode: z.string().trim().min(3).max(20),
  paymentMethod: z.enum(["CARD", "MOCK_WALLET", "COD"]).default("CARD"),
});

const updateStatusSchema = z.object({
  status: z.enum(["PENDING", "CONFIRMED", "SHIPPED", "DELIVERED"]),
});

router.use(requireAuth);

router.post("/checkout", validateBody(checkoutSchema), async (req, res, next) => {
  try {
    const shipping = req.body as z.infer<typeof checkoutSchema>;

    const cartItems = await prisma.cartItem.findMany({
      where: { userId: req.user!.id },
      include: { product: true },
    });

    if (cartItems.length === 0) {
      throw new AppError("Your cart is empty", 400, "EMPTY_CART");
    }

    for (const item of cartItems) {
      if (item.quantity > item.product.stock) {
        throw new AppError(
          `Insufficient stock for ${item.product.title} (${item.product.stock} left)`,
          400,
          "INSUFFICIENT_STOCK"
        );
      }
    }

    const totalAmount = Number(
      cartItems
        .reduce((sum, item) => sum + item.quantity * item.product.price, 0)
        .toFixed(2)
    );
    const paymentRef = `MOCK-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          userId: req.user!.id,
          status: "PENDING",
          totalAmount,
          shippingName: shipping.shippingName,
          shippingAddress: shipping.shippingAddress,
          shippingCity: shipping.shippingCity,
          shippingPostalCode: shipping.shippingPostalCode,
          paymentMethod: shipping.paymentMethod,
          paymentRef,
          items: {
            create: cartItems.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              unitPrice: item.product.price,
            })),
          },
        },
        include: {
          items: { include: { product: true } },
        },
      });

      for (const item of cartItems) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { decrement: item.quantity } },
        });
      }

      await tx.cartItem.deleteMany({ where: { userId: req.user!.id } });
      return created;
    });

    return sendSuccess(res, order, "Order placed successfully", 201);
  } catch (err) {
    return next(err);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const isPrivileged = req.user!.role === "SELLER" || req.user!.role === "ADMIN";
    const orders = await prisma.order.findMany({
      where: isPrivileged ? undefined : { userId: req.user!.id },
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, name: true, email: true } },
        items: { include: { product: true } },
      },
    });
    return sendSuccess(res, orders, "Orders retrieved");
  } catch (err) {
    return next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: {
        user: { select: { id: true, name: true, email: true } },
        items: { include: { product: true } },
      },
    });

    if (!order) {
      throw new AppError("Order not found", 404, "ORDER_NOT_FOUND");
    }

    const isPrivileged = req.user!.role === "SELLER" || req.user!.role === "ADMIN";
    if (!isPrivileged && order.userId !== req.user!.id) {
      throw new AppError("Not authorized to view this order", 403, "FORBIDDEN");
    }

    return sendSuccess(res, order, "Order retrieved");
  } catch (err) {
    return next(err);
  }
});

router.patch(
  "/:id/status",
  requireRole("SELLER", "ADMIN"),
  validateBody(updateStatusSchema),
  async (req, res, next) => {
    try {
      const { status } = req.body as z.infer<typeof updateStatusSchema>;
      const existing = await prisma.order.findUnique({
        where: { id: req.params.id },
      });
      if (!existing) {
        throw new AppError("Order not found", 404, "ORDER_NOT_FOUND");
      }

      const updated = await prisma.order.update({
        where: { id: existing.id },
        data: { status },
        include: {
          user: { select: { id: true, name: true, email: true } },
          items: { include: { product: true } },
        },
      });
      return sendSuccess(res, updated, `Order status updated to ${status}`);
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
