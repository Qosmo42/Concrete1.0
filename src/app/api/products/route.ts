
import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

const PAGE_SIZE = 20;

const headers = {
  "Cache-Control": "no-store",
};

export async function GET(request: NextRequest) {
  await connection();

  const startedAt = performance.now();

  const searchParams = request.nextUrl.searchParams;

  const q = searchParams.get("q")?.trim() ?? "";
  const category =
    searchParams.get("category")?.trim() ?? "";

  const cursor = searchParams.get("cursor");

  if (q.length > 100 || category.length > 200) {
    return NextResponse.json(
      { error: "Invalid search parameters" },
      { status: 400, headers }
    );
  }

  if (
    cursor !== null &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursor)
  ) {
    return NextResponse.json(
      { error: "Invalid cursor" },
      { status: 400, headers }
    );
  }

  const where: Prisma.ProductWhereInput = {
    status: "PUBLISHED",

    vendor: {
      status: "APPROVED",
    },

    ...(q
      ? {
          OR: [
            {
              title: {
                contains: q,
                mode: "insensitive",
              },
            },
            {
              description: {
                contains: q,
                mode: "insensitive",
              },
            },
          ],
        }
      : {}),

    ...(category
      ? {
          category: {
            OR: [
              { path: category },
              {
                path: {
                  startsWith: `${category}/`,
                },
              },
            ],
          },
        }
      : {}),

    ...(cursor
      ? {
          id: {
            gt: cursor,
          },
        }
      : {}),
  };

  try {
    const products = await prisma.product.findMany({
      where,

      orderBy: {
        id: "asc",
      },

      take: PAGE_SIZE + 1,

      select: {
        id: true,
        title: true,
        description: true,
        priceCents: true,
        stock: true,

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
          select: {
            url: true,
            alt: true,
          },
        },
      },
    });

    const hasMore = products.length > PAGE_SIZE;

    const items = products.slice(0, PAGE_SIZE);

    const nextCursor = hasMore
      ? items[items.length - 1].id
      : null;

    console.info(
      JSON.stringify({
        event: "products_api",
        status: 200,
        count: items.length,
        durationMs: Math.round(
          performance.now() - startedAt
        ),
      })
    );

    return NextResponse.json(
      {
        products: items,
        pagination: {
          pageSize: PAGE_SIZE,
          hasMore,
          nextCursor,
        },
      },
      { headers }
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "products_api",
        status: 503,
        durationMs: Math.round(
          performance.now() - startedAt
        ),
      }),
      error
    );

    return NextResponse.json(
      { error: "Unable to retrieve products" },
      { status: 503, headers }
    );
  }
}
