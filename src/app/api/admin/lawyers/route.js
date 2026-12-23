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

export async function GET() {
  try {
    await requireAdmin();
    const lawyers = await prisma.lawyer.findMany({
      orderBy: [{ displayOrder: "asc" }, { fullName: "asc" }],
      include: {
        photo: true,
        practiceAreas: { include: { practiceArea: true } },
      },
    });
    return NextResponse.json({ lawyers });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load lawyers" }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const body = await req.json();
    const parsed = lawyerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid lawyer data" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const slug = await uniqueLawyerSlug(data.slug || data.fullName);

    const lawyer = await prisma.lawyer.create({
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
    revalidatePath(`/people/${lawyer.slug}`);

    return NextResponse.json({ lawyer }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to create lawyer" }, { status: 500 });
  }
}
