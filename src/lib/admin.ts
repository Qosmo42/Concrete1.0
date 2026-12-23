
import "server-only";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function getAdminVendors() {
  await requireRole("ADMIN");

  const vendors = await prisma.vendor.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      status: true,

      owner: {
        select: {
          name: true,
          email: true,
        },
      },

      _count: {
        select: {
          products: true,
        },
      },
    },

    orderBy: {
      name: "asc",
    },
  });

  return vendors;
}
