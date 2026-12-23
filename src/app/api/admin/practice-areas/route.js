import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, verifySameOriginRequest } from "@/lib/auth";
import { practiceAreaSchema } from "@/lib/validators";
import { slugify } from "@/lib/utils";

async function uniquePracticeSlug(base, excludeId) {
  let candidate = slugify(base) || `practice-${Date.now()}`;
  let suffix = 1;
  while (true) {
    const existing = await prisma.practiceArea.findUnique({ where: { slug: candidate } });
    if (!existing || existing.id === excludeId) return candidate;
    candidate = `${slugify(base)}-${suffix++}`;
  }
}

export async function GET() {
  try {
    await requireAdmin();
    const practiceAreas = await prisma.practiceArea.findMany({
      orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
    });
    return NextResponse.json({ practiceAreas });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load practice areas" }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const body = await req.json();
    const parsed = practiceAreaSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid practice area payload" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const slug = await uniquePracticeSlug(data.slug || data.name);

    const practiceArea = await prisma.practiceArea.create({
      data: {
        name: data.name,
        slug,
        summary: data.summary,
        overview: data.overview,
        services: JSON.stringify(data.services),
        expertise: data.expertise,
        clientNeeds: JSON.stringify(data.clientNeeds),
        displayOrder: data.displayOrder,
        isPublished: data.isPublished,
      },
    });

    revalidatePath("/");
    revalidatePath("/practice-areas");
    revalidatePath(`/practice-areas/${practiceArea.slug}`);

    return NextResponse.json({ practiceArea }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to create practice area" }, { status: 500 });
  }
}
