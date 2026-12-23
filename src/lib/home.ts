
import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getProducts } from "@/lib/products";

export async function getHomeData() {
  "use cache";

  cacheLife("marketplace");

  cacheTag(
    "homepage",
    "products",
    "vendors",
    "categories"
  );

  const [result, categories, vendorCount] =
    await Promise.all([
      getProducts({
        page: 1,
      }),

      prisma.category.findMany({
        where: {
          parentId: null,
        },
        orderBy: {
          name: "asc",
        },
      }),

      prisma.vendor.count({
        where: {
          status: "APPROVED",
        },
      }),
    ]);

  return {
    featuredProducts: result.products.slice(0, 8),
    productCount: result.total,
    categories,
    vendorCount,
  };
}
