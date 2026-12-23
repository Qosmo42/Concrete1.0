import React from "react";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseJsonArray } from "@/lib/utils";
import { AdminShell } from "@/components/admin/AdminShell";
import { LawyersManager } from "@/components/admin/LawyersManager";

export const dynamic = "force-dynamic";

export default async function AdminLawyersPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");

  const [lawyers, practiceAreas] = await Promise.all([
    prisma.lawyer.findMany({
      orderBy: [{ displayOrder: "asc" }, { fullName: "asc" }],
      include: {
        photo: true,
        practiceAreas: true,
      },
    }),
    prisma.practiceArea.findMany({
      orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
  ]);

  const mapped = lawyers.map((l) => ({
    id: l.id,
    fullName: l.fullName,
    slug: l.slug,
    designation: l.designation,
    bio: l.bio,
    qualifications: parseJsonArray(l.qualifications, []),
    memberships: parseJsonArray(l.memberships, []),
    experience: l.experience,
    email: l.email,
    phone: l.phone,
    location: l.location,
    photoId: l.photoId,
    photoUrl: l.photo?.url ?? null,
    practiceAreaIds: l.practiceAreas.map((pa) => pa.practiceAreaId),
    isPublished: l.isPublished,
    isFeatured: l.isFeatured,
    displayOrder: l.displayOrder,
  }));

  return (
    <AdminShell adminName={admin.name} adminEmail={admin.email}>
      <LawyersManager initialLawyers={mapped} practiceAreas={practiceAreas} />
    </AdminShell>
  );
}
