
"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

type WishlistActionState = {
  error?: string;
  success?: string;
  saved?: boolean;
};

const wishlistSchema = z.object({
  productId: z.string().uuid(),
  intent: z.enum(["add", "remove"]),
});

export async function wishlistAction(
  _previousState: WishlistActionState,
  formData: FormData
): Promise<WishlistActionState> {
  const user = await requireRole("BUYER");

  const validated = wishlistSchema.safeParse({
    productId: formData.get("productId"),
    intent: formData.get("intent"),
  });

  if (!validated.success) {
    return {
      error: "Invalid wishlist request.",
    };
  }

  const { productId, intent } = validated.data;

  try {
    if (intent === "add") {
      const product = await prisma.product.findFirst({
        where: {
          id: productId,
          status: "PUBLISHED",
          vendor: {
            status: "APPROVED",
          },
        },
        select: {
          id: true,
        },
      });

      if (!product) {
        return {
          error: "This product is no longer available.",
        };
      }

      await prisma.wishlist.createMany({
        data: [
          {
            userId: user.id,
            productId,
          },
        ],
        skipDuplicates: true,
      });
    } else {
      await prisma.wishlist.deleteMany({
        where: {
          userId: user.id,
          productId,
        },
      });
    }

    console.info(
      JSON.stringify({
        event:
          intent === "add"
            ? "wishlist_product_added"
            : "wishlist_product_removed",
        userId: user.id,
        productId,
      })
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "wishlist_action_failed",
        userId: user.id,
        productId,
        message:
          error instanceof Error
            ? error.message
            : "Unknown error",
      })
    );

    return {
      error: "Unable to update wishlist. Please try again.",
    };
  }

  revalidatePath("/account");
  revalidatePath("/account/wishlist");
  revalidatePath(`/products/${productId}`);

  return {
    saved: intent === "add",
    success:
      intent === "add"
        ? "Product added to your wishlist."
        : "Product removed from your wishlist.",
  };
}
