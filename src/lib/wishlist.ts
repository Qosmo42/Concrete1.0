
import "server-only";

import { prisma } from "@/lib/prisma";
import { requireRole, getCurrentUser } from "@/lib/auth";

export async function getWishlistStatus(productId: string) {
  const user = await getCurrentUser();

  if (!user) {
    return {
      authenticated: false,
      canSave: false,
      saved: false,
    };
  }

  if (user.role !== "BUYER") {
    return {
      authenticated: true,
      canSave: false,
      saved: false,
    };
  }

  const item = await prisma.wishlist.findUnique({
    where: {
      userId_productId: {
        userId: user.id,
        productId,
      },
    },
    select: {
      productId: true,
    },
  });

  return {
    authenticated: true,
    canSave: true,
    saved: Boolean(item),
  };
}

export async function getBuyerWishlist() {
  const user = await requireRole("BUYER");

  const items = await prisma.wishlist.findMany({
    where: {
      userId: user.id,
    },
    include: {
      product: {
        include: {
          vendor: {
            select: {
              name: true,
              slug: true,
              status: true,
            },
          },
          category: {
            select: {
              name: true,
              path: true,
            },
          },
          images: {
            orderBy: {
              position: "asc",
            },
            take: 1,
          },
        },
      },
    },
    orderBy: [
      {
        createdAt: "desc",
      },
      {
        productId: "asc",
      },
    ],
  });

  return items;
}
