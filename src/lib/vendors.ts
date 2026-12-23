
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";

export async function getVendors() {
      "use cache";

  cacheLife("marketplace");
  cacheTag("vendors");
  return prisma.vendor.findMany({
    where: {
      status: "APPROVED",
    },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      _count: {
        select: {
          products: {
            where: {
              status: "PUBLISHED",
            },
          },
        },
      },
    },
    orderBy: {
      name: "asc",
    },
  });
}

export async function getVendorBySlug(slug: string) {
  return prisma.vendor.findFirst({
    where: {
      slug,
      status: "APPROVED",
    },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      _count: {
        select: {
          products: {
            where: {
              status: "PUBLISHED",
            },
          },
        },
      },
    },
  });
}

export async function getVendorProducts(vendorId: string) {
      "use cache";

  cacheLife("marketplace");
  cacheTag("products", "vendors", "categories");
  return prisma.product.findMany({
    where: {
      vendorId,
      status: "PUBLISHED",
      vendor: {
        status: "APPROVED",
      },
    },
    include: {
      vendor: {
        select: {
          name: true,
          slug: true,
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
    orderBy: [
      { createdAt: "desc" },
      { id: "asc" },
    ],
    take: 48,
  });
}
