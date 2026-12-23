
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";

export async function getRootCategories() {
      "use cache";

  cacheLife("marketplace");
  cacheTag("categories");
  return prisma.category.findMany({
    where: {
      parentId: null,
    },
    orderBy: {
      name: "asc",
    },
  });
}

export async function getCategoryByPath(path: string) {
      "use cache";
    cacheLife("marketplace");
    cacheTag("categories");
  return prisma.category.findUnique({
    where: {
      path,
    },
  });
}

export async function getChildCategories(parentId: string) {
      "use cache";
    cacheLife("marketplace");
    cacheTag("categories");
  return prisma.category.findMany({
    where: {
      parentId,
    },
    orderBy: {
      name: "asc",
    },
  });
}
