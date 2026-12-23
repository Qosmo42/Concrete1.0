
import "server-only";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function getVendorInventory() {
  const user = await requireRole("VENDOR");

  const [vendors, products] = await Promise.all([
    prisma.vendor.findMany({
      where: {
        ownerId: user.id,
      },
      select: {
        id: true,
        name: true,
        status: true,
      },
    }),

    prisma.product.findMany({
      where: {
        vendor: {
          ownerId: user.id,
        },
      },
      include: {
        vendor: {
          select: {
            name: true,
            status: true,
          },
        },
        category: {
          select: {
            name: true,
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
    }),
  ]);

  return {
    vendors,
    products,
    canCreateProduct: vendors.some(
      (vendor) => vendor.status === "APPROVED"
    ),
  };
}

export async function getProductFormData() {
  const user = await requireRole("VENDOR");

  const [vendors, categories] = await Promise.all([
    prisma.vendor.findMany({
      where: {
        ownerId: user.id,
        status: "APPROVED",
      },
      select: {
        id: true,
        name: true,
      },
      orderBy: {
        name: "asc",
      },
    }),

    prisma.category.findMany({
      select: {
        id: true,
        name: true,
        path: true,
      },
      orderBy: {
        path: "asc",
      },
    }),
  ]);

  return {
    vendors,
    categories,
  };
}

export async function getVendorProductForEdit(
  productId: string
) {
  const user = await requireRole("VENDOR");

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuidPattern.test(productId)) {
    return null;
  }

  return prisma.product.findFirst({
    where: {
      id: productId,
      vendor: {
        ownerId: user.id,
        status: "APPROVED",
      },
    },
    include: {
      vendor: {
        select: {
          id: true,
          name: true,
        },
      },
      category: {
        select: {
          id: true,
          name: true,
          path: true,
        },
      },
      images: {
        orderBy: {
          position: "asc",
        },
      },
    },
  });
}
