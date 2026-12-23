
import "server-only";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

export async function getVendorOrders() {
  const user = await requireRole("VENDOR");

  const orders = await prisma.order.findMany({
    where: {
      items: {
        some: {
          product: {
            vendor: {
              ownerId: user.id,
            },
          },
        },
      },
    },

    select: {
      id: true,
      status: true,
      createdAt: true,
      updatedAt: true,

      user: {
        select: {
          name: true,
        },
      },

      items: {
        where: {
          product: {
            vendor: {
              ownerId: user.id,
            },
          },
        },

        select: {
          id: true,
          quantity: true,
          unitPriceCents: true,

          product: {
            select: {
              id: true,
              title: true,

              vendor: {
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
          },
        },
      },

      _count: {
        select: {
          items: true,
        },
      },
    },

    orderBy: [
      {
        createdAt: "desc",
      },
      {
        id: "asc",
      },
    ],
  });

  return orders.map((order) => ({
    ...order,

    vendorTotalCents: order.items.reduce(
      (total, item) =>
        total +
        item.quantity * item.unitPriceCents,
      0
    ),

    canManage:
      order.items.length > 0 &&
      order.items.length === order._count.items,
  }));
}
