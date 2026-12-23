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

export async function PATCH(req, { params }) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.practiceArea.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Practice area not found" }, { status: 404 });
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
    const slug = await uniquePracticeSlug(data.slug || data.name, id);

    const practiceArea = await prisma.practiceArea.update({
      where: { id },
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
    revalidatePath(`/practice-areas/${existing.slug}`);
    revalidatePath(`/practice-areas/${practiceArea.slug}`);

    return NextResponse.json({ practiceArea });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update practice area" }, { status: 500 });
  }
}

export async function DELETE(_req, { params }) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.practiceArea.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Practice area not found" }, { status: 404 });
    }

    await prisma.practiceArea.delete({ where: { id } });

    revalidatePath("/");
    revalidatePath("/practice-areas");
    revalidatePath(`/practice-areas/${existing.slug}`);

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to delete practice area" }, { status: 500 });
  }
}
