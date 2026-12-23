import React from "react";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseJsonArray } from "@/lib/utils";
import { AdminShell } from "@/components/admin/AdminShell";
import { PracticeAreasManager } from "@/components/admin/PracticeAreasManager";

export const dynamic = "force-dynamic";

export default async function AdminPracticeAreasPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");

  const rows = await prisma.practiceArea.findMany({
    orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
  });

  const mapped = rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    summary: r.summary,
    overview: r.overview,
    services: parseJsonArray(r.services, []),
    expertise: r.expertise,
    clientNeeds: parseJsonArray(r.clientNeeds, []),
    displayOrder: r.displayOrder,
    isPublished: r.isPublished,
  }));

  return (
    <AdminShell adminName={admin.name} adminEmail={admin.email}>
      <PracticeAreasManager initialAreas={mapped} />
    </AdminShell>
  );
}
