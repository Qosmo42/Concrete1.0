
import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { timingSafeEqual } from "node:crypto";

const allowedTags = new Set([
  "homepage",
  "products",
  "vendors",
  "categories",
]);

function isValidSecret(provided: string) {
  const expected = process.env.REVALIDATION_SECRET;

  if (!expected) {
    return false;
  }

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);

  return (
    a.length === b.length &&
    timingSafeEqual(a, b)
  );
}

export async function POST(request: NextRequest) {
  const secret =
    request.headers.get("x-revalidation-secret") ?? "";

  if (!isValidSecret(secret)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON" },
      { status: 400 }
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    !("tag" in body) ||
    typeof body.tag !== "string" ||
    !allowedTags.has(body.tag)
  ) {
    return NextResponse.json(
      { error: "Invalid cache tag" },
      { status: 400 }
    );
  }

  revalidateTag(body.tag, { expire: 0 });

  console.info(
    JSON.stringify({
      event: "cache_revalidation",
      tag: body.tag,
    })
  );

  return NextResponse.json({
    revalidated: true,
    tag: body.tag,
  });
}
