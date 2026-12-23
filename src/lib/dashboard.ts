
import "server-only";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function getBuyerDashboardData() {
  const user = await requireRole("BUYER");

  const [totalOrders, wishlistCount] =
    await Promise.all([
      prisma.order.count({
        where: {
          userId: user.id,
        },
      }),

      prisma.wishlist.count({
        where: {
          userId: user.id,
        },
      }),
    ]);

  return {
    user,
    totalOrders,
    wishlistCount,
  };
}

export async function getVendorDashboardData() {
  const user = await requireRole("VENDOR");

  const [
    vendors,
    totalProducts,
    publishedProducts,
  ] = await Promise.all([
    prisma.vendor.findMany({
      where: {
        ownerId: user.id,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
      },
      orderBy: {
        name: "asc",
      },
    }),

    prisma.product.count({
      where: {
        vendor: {
          ownerId: user.id,
        },
      },
    }),

    prisma.product.count({
      where: {
        vendor: {
          ownerId: user.id,
        },
        status: "PUBLISHED",
      },
    }),
  ]);

  return {
    user,
    vendors,
    totalProducts,
    publishedProducts,
  };
}

export async function getAdminDashboardData() {
  const user = await requireRole("ADMIN");

  const [
    totalUsers,
    totalVendors,
    pendingVendors,
    totalOrders,
    totalProducts,
    totalBuyers,
  ] = await Promise.all([
    prisma.user.count(),

    prisma.vendor.count(),

    prisma.vendor.count({
      where: {
        status: "PENDING",
      },
    }),

    prisma.order.count(),

    prisma.product.count(),

    prisma.user.count({
      where: {
        role: "BUYER",
      },
    }),
  ]);

  return {
    user,
    totalUsers,
    totalVendors,
    pendingVendors,
    totalOrders,
    totalProducts,
    totalBuyers,
  };
}
