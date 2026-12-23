
"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

type VendorOrderState = {
  error?: string;
  success?: string;
};

const vendorOrderSchema = z.object({
  orderId: z.string().uuid(),
  intent: z.enum(["confirm", "complete"]),
});

export async function updateVendorOrderAction(
  _previousState: VendorOrderState,
  formData: FormData
): Promise<VendorOrderState> {
  const user = await requireRole("VENDOR");

  const validated = vendorOrderSchema.safeParse({
    orderId: formData.get("orderId"),
    intent: formData.get("intent"),
  });

  if (!validated.success) {
    return {
      error: "Invalid order update request.",
    };
  }

  const { orderId, intent } = validated.data;

  const expectedStatus =
    intent === "confirm"
      ? "RESERVED"
      : "CONFIRMED";

  const nextStatus =
    intent === "confirm"
      ? "CONFIRMED"
      : "COMPLETED";

  try {
    const result = await prisma.order.updateMany({
      where: {
        id: orderId,

        status: expectedStatus,

        items: {
          some: {
            product: {
              vendor: {
                ownerId: user.id,
              },
            },
          },

          every: {
            product: {
              vendor: {
                ownerId: user.id,
              },
            },
          },
        },
      },

      data: {
        status: nextStatus,
      },
    });

    if (result.count !== 1) {
      return {
        error:
          "This order is no longer accessible or the requested status transition is not permitted. Refresh and try again.",
      };
    }

    console.info(
      JSON.stringify({
        event: "vendor_order_status_updated",
        orderId,
        userId: user.id,
        previousStatus: expectedStatus,
        nextStatus,
      })
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "vendor_order_update_failed",
        orderId,
        userId: user.id,
        message:
          error instanceof Error
            ? error.message
            : "Unknown error",
      })
    );

    return {
      error: "Unable to update order. Please try again.",
    };
  }

  revalidatePath("/vendor/orders");
  revalidatePath("/vendor/dashboard");

  revalidatePath("/account");
  revalidatePath("/account/orders");
  revalidatePath(`/account/orders/${orderId}`);

  revalidatePath("/admin");
  revalidatePath("/admin/reports");

  return {
    success:
      intent === "confirm"
        ? "Order confirmed successfully."
        : "Order completed successfully.",
  };
}
