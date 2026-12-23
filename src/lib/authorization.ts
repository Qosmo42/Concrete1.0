
import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

function isValidUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    id
  );
}

export async function requireOwnedVendor(
  vendorId: string
) {
  const user = await requireRole("VENDOR");

  if (!isValidUuid(vendorId)) {
    notFound();
  }

  const vendor = await prisma.vendor.findFirst({
    where: {
      id: vendorId,
      ownerId: user.id,
    },
  });

  if (!vendor) {
    notFound();
  }

  return vendor;
}

export async function requireOwnedProduct(
  productId: string
) {
  const user = await requireRole("VENDOR");

  if (!isValidUuid(productId)) {
    notFound();
  }

  const product = await prisma.product.findFirst({
    where: {
      id: productId,
      vendor: {
        ownerId: user.id,
      },
    },
    include: {
      vendor: true,
      category: true,
      images: true,
    },
  });

  if (!product) {
    notFound();
  }

  return product;
}
