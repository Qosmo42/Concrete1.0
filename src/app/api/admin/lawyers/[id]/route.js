import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, verifySameOriginRequest } from "@/lib/auth";
import { lawyerSchema } from "@/lib/validators";
import { slugify } from "@/lib/utils";

async function uniqueLawyerSlug(base, excludeId) {
  let candidate = slugify(base) || `lawyer-${Date.now()}`;
  let suffix = 1;
  while (true) {
    const existing = await prisma.lawyer.findUnique({ where: { slug: candidate } });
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
    const existing = await prisma.lawyer.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Lawyer not found" }, { status: 404 });
    }

    const body = await req.json();

    if (typeof body.isPublished === "boolean" && Object.keys(body).length === 1) {
      const updated = await prisma.lawyer.update({
        where: { id },
        data: { isPublished: body.isPublished },
        include: { photo: true, practiceAreas: { include: { practiceArea: true } } },
      });
      revalidatePath("/");
      revalidatePath("/people");
      revalidatePath(`/people/${updated.slug}`);
      return NextResponse.json({ lawyer: updated });
    }

    const parsed = lawyerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid lawyer data" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const slug = await uniqueLawyerSlug(data.slug || data.fullName, id);

    const updated = await prisma.lawyer.update({
      where: { id },
      data: {
        fullName: data.fullName,
        slug,
        designation: data.designation,
        bio: data.bio,
        qualifications: JSON.stringify(data.qualifications),
        memberships: JSON.stringify(data.memberships),
        experience: data.experience,
        email: data.email || null,
        phone: data.phone || null,
        location: data.location || null,
        photoId: data.photoId || null,
        isPublished: data.isPublished,
        isFeatured: data.isFeatured,
        displayOrder: data.displayOrder,
        practiceAreas: {
          deleteMany: {},
          create: data.practiceAreaIds.map((practiceAreaId) => ({
            practiceAreaId,
          })),
        },
      },
      include: {
        photo: true,
        practiceAreas: { include: { practiceArea: true } },
      },
    });

    revalidatePath("/");
    revalidatePath("/people");
    revalidatePath(`/people/${existing.slug}`);
    revalidatePath(`/people/${updated.slug}`);

    return NextResponse.json({ lawyer: updated });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update lawyer" }, { status: 500 });
  }
}

export async function DELETE(_req, { params }) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.lawyer.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Lawyer not found" }, { status: 404 });
    }

    await prisma.lawyer.delete({ where: { id } });

    revalidatePath("/");
    revalidatePath("/people");
    revalidatePath(`/people/${existing.slug}`);

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to delete lawyer" }, { status: 500 });
  }
}
