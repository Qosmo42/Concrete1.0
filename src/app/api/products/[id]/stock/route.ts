
import { NextResponse } from "next/server";
import { connection } from "next/server";

import { prisma } from "@/lib/prisma";

type Props = {
  params: Promise<{ id: string }>;
};

const headers = {
  "Cache-Control": "no-store, max-age=0",
};

export async function GET(
  _request: Request,
  { params }: Props
) {
  await connection();

  const { id } = await params;

  const isValidId =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

  if (!isValidId) {
    return NextResponse.json(
      { error: "Invalid product ID" },
      { status: 400, headers }
    );
  }

  try {
    const product = await prisma.product.findFirst({
      where: {
        id,
        status: "PUBLISHED",
        vendor: {
          status: "APPROVED",
        },
      },
      select: {
        id: true,
        stock: true,
      },
    });

    if (!product) {
      return NextResponse.json(
        { error: "Product not found" },
        { status: 404, headers }
      );
    }

    return NextResponse.json(
      {
        productId: product.id,
        stock: product.stock,
        available: product.stock > 0,
        checkedAt: new Date().toISOString(),
      },
      { headers }
    );
  } catch (error) {
    console.error("Stock query failed:", error);

    return NextResponse.json(
      { error: "Unable to retrieve stock" },
      { status: 503, headers }
    );
  }
}
