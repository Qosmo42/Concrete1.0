
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

export const PAGE_SIZE = 12;

export type ProductQuery = {
  q?: string;
  category?: string;
  min?: number;
  max?: number;
  sort?: string;
  page?: number;
};

const productInclude = {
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
} satisfies Prisma.ProductInclude;

export type CatalogueProduct = Prisma.ProductGetPayload<{
  include: typeof productInclude;
}>;

export async function getProducts(query: ProductQuery = {}) {
      "use cache";

  cacheLife("marketplace");
  cacheTag("products", "vendors", "categories");
  const where: Prisma.ProductWhereInput = {
    status: "PUBLISHED",
    vendor: {
      status: "APPROVED",
    },
  };

  if (query.q) {
    where.OR = [
      {
        title: {
          contains: query.q,
          mode: "insensitive",
        },
      },
      {
        description: {
          contains: query.q,
          mode: "insensitive",
        },
      },
    ];
  }

  if (query.category) {
    where.category = {
      OR: [
        { path: query.category },
        {
          path: {
            startsWith: `${query.category}/`,
          },
        },
      ],
    };
  }

  if (query.min !== undefined || query.max !== undefined) {
    where.priceCents = {
      ...(query.min !== undefined
        ? { gte: Math.round(query.min * 100) }
        : {}),
      ...(query.max !== undefined
        ? { lte: Math.round(query.max * 100) }
        : {}),
    };
  }

  let orderBy: Prisma.ProductOrderByWithRelationInput[];

  switch (query.sort) {
    case "price-asc":
      orderBy = [{ priceCents: "asc" }, { id: "asc" }];
      break;

    case "price-desc":
      orderBy = [{ priceCents: "desc" }, { id: "asc" }];
      break;

    case "name-asc":
      orderBy = [{ title: "asc" }, { id: "asc" }];
      break;

    case "name-desc":
      orderBy = [{ title: "desc" }, { id: "asc" }];
      break;

    default:
      orderBy = [{ createdAt: "desc" }, { id: "asc" }];
  }

  const total = await prisma.product.count({ where });

  const totalPages = Math.max(
    1,
    Math.ceil(total / PAGE_SIZE)
  );

  const requestedPage =
    Number.isSafeInteger(query.page) && (query.page ?? 0) > 0
      ? query.page!
      : 1;

  const page = Math.min(requestedPage, totalPages);

  const products = await prisma.product.findMany({
    where,
    include: productInclude,
    orderBy,
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  return {
    products,
    total,
    page,
    totalPages,
  };
}

export async function getProductById(id: string) {
      "use cache";

  cacheLife("marketplace");
  cacheTag("products", `product:${id}`, "vendors", "categories");
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuidPattern.test(id)) {
    return null;
  }

  return prisma.product.findFirst({
    where: {
      id,
      status: "PUBLISHED",
      vendor: {
        status: "APPROVED",
      },
    },
    include: {
      vendor: true,
      category: true,
      images: {
        orderBy: {
          position: "asc",
        },
      },
    },
  });
}
