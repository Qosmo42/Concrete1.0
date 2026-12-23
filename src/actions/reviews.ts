
"use server";

import { z } from "zod";
import { revalidatePath, updateTag } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

type ReviewState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

const reviewSchema = z.object({
  productId: z.string().uuid(),

  rating: z
    .string()
    .regex(/^[1-5]$/, "Select a rating from 1 to 5.")
    .transform(Number),

  comment: z
    .string()
    .trim()
    .min(10, "Write at least 10 characters.")
    .max(1000, "Review cannot exceed 1000 characters."),
});

export async function submitReviewAction(
  _previousState: ReviewState,
  formData: FormData
): Promise<ReviewState> {
  const user = await requireRole("BUYER");

  const validated = reviewSchema.safeParse({
    productId: formData.get("productId"),
    rating: formData.get("rating"),
    comment: formData.get("comment"),
  });

  if (!validated.success) {
    return {
      error: "Please correct the highlighted fields.",
      fieldErrors: validated.error.flatten().fieldErrors,
    };
  }

  const { productId, rating, comment } =
    validated.data;

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const product = await tx.product.findFirst({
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
            error: "This product is unavailable.",
          };
        }

        const completedOrder =
          await tx.order.findFirst({
            where: {
              userId: user.id,
              status: "COMPLETED",
              items: {
                some: {
                  productId,
                },
              },
            },
            select: {
              id: true,
            },
          });

        if (!completedOrder) {
          return {
            error:
              "You must complete an order for this product before reviewing it.",
          };
        }

        const existingReview =
          await tx.review.findFirst({
            where: {
              userId: user.id,
              productId,
            },
            select: {
              id: true,
            },
          });

        if (existingReview) {
          return {
            error:
              "You have already reviewed this product.",
          };
        }

        await tx.review.create({
          data: {
            userId: user.id,
            productId,
            rating,
            comment,
          },
        });

        return {
          success: "Your review has been submitted.",
        };
      }
    );

    if (result.error) {
      return {
        error: result.error,
      };
    }

    console.info(
      JSON.stringify({
        event: "product_review_created",
        productId,
        userId: user.id,
        rating,
      })
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return {
        error:
          "You have already reviewed this product.",
      };
    }

    console.error(
      JSON.stringify({
        event: "product_review_failed",
        productId,
        userId: user.id,
        message:
          error instanceof Error
            ? error.message
            : "Unknown error",
      })
    );

    return {
      error: "Unable to submit review. Please try again.",
    };
  }

  updateTag("products");
  updateTag(`product:${productId}`);

  revalidatePath(`/products/${productId}`);
  revalidatePath("/account/orders");

  return {
    success: "Your review has been submitted successfully.",
  };
}
