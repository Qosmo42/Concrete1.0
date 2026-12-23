
"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";

import { requireRole } from "@/lib/auth";
import {
  createReservation,
  ReservationError,
  cancelBuyerOrder,
  OrderCancellationError,
} from "@/lib/orders";

type ReservationState = {
  error?: string;
};

const reservationSchema = z.object({
  productId: z.string().uuid(),

  quantity: z
    .string()
    .regex(/^\d+$/, "Enter a valid quantity.")
    .transform(Number)
    .pipe(
      z.number().int().min(1).max(10)
    ),
});

export async function reserveProductAction(
  _previousState: ReservationState,
  formData: FormData
): Promise<ReservationState> {
  const user = await requireRole("BUYER");

  const validated = reservationSchema.safeParse({
    productId: formData.get("productId"),
    quantity: formData.get("quantity"),
  });

  if (!validated.success) {
    return {
      error: "Enter a valid quantity between 1 and 10.",
    };
  }

  const { productId, quantity } = validated.data;

  let orderId: string;

  try {
    const result = await createReservation({
      userId: user.id,
      productId,
      quantity,
    });

    orderId = result.orderId;

    console.info(
      JSON.stringify({
        event: "reservation_created",
        orderId,
        userId: user.id,
        productId,
        quantity,
        totalCents: result.totalCents,
        remainingStock: result.remainingStock,
      })
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "reservation_failed",
        userId: user.id,
        productId,
        quantity,
        message:
          error instanceof Error
            ? error.message
            : "Unknown error",
      })
    );

    if (error instanceof ReservationError) {
      return {
        error: error.message,
      };
    }

    return {
      error:
        "Unable to complete reservation. Please try again.",
    };
  }

  updateTag("products");
  updateTag(`product:${productId}`);
  updateTag("homepage");
  updateTag("vendors");

  revalidatePath(`/products/${productId}`);
  revalidatePath("/account");
  revalidatePath("/account/orders");
  revalidatePath("/account/wishlist");
  revalidatePath("/vendor/dashboard");
  revalidatePath("/vendor/products");
  revalidatePath("/vendor/orders");
  revalidatePath("/admin");

  redirect(`/account/orders/${orderId}`);
}

type CancelOrderState = {
  error?: string;
  success?: string;
};

export async function cancelOrderAction(
  _previousState: CancelOrderState,
  formData: FormData
): Promise<CancelOrderState> {
  const user = await requireRole("BUYER");

  const validated = z
    .string()
    .uuid()
    .safeParse(formData.get("orderId"));

  if (!validated.success) {
    return {
      error: "Invalid order ID.",
    };
  }

  const orderId = validated.data;

  let productIds: string[];

  try {
    const result = await cancelBuyerOrder(
      user.id,
      orderId
    );

    productIds = result.productIds;

    console.info(
      JSON.stringify({
        event: "order_cancelled",
        orderId,
        userId: user.id,
        productIds,
      })
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "order_cancellation_failed",
        orderId,
        userId: user.id,
        message:
          error instanceof Error
            ? error.message
            : "Unknown error",
      })
    );

    if (error instanceof OrderCancellationError) {
      return {
        error: error.message,
      };
    }

    return {
      error: "Unable to cancel order. Please try again.",
    };
  }

  updateTag("products");
  updateTag("vendors");
  updateTag("homepage");

  for (const productId of productIds) {
    updateTag(`product:${productId}`);
    revalidatePath(`/products/${productId}`);
  }

  revalidatePath("/account");
  revalidatePath("/account/orders");
  revalidatePath(`/account/orders/${orderId}`);
  revalidatePath("/account/wishlist");

  revalidatePath("/vendor/dashboard");
  revalidatePath("/vendor/products");
  revalidatePath("/vendor/orders");

  revalidatePath("/admin");
  revalidatePath("/admin/reports");

  return {
    success: "Order cancelled successfully. Stock restored.",
  };
}
