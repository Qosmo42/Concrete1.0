import React from "react";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AdminShell } from "@/components/admin/AdminShell";
import { InquiriesManager } from "@/components/admin/InquiriesManager";

export const dynamic = "force-dynamic";

export default async function AdminInquiriesPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");

  const rows = await prisma.contactInquiry.findMany({
    orderBy: { createdAt: "desc" },
  });

  const mapped = rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
  }));

  return (
    <AdminShell adminName={admin.name} adminEmail={admin.email}>
      <InquiriesManager initialInquiries={mapped} />
    </AdminShell>
  );
}
