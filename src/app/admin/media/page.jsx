import React from "react";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AdminShell } from "@/components/admin/AdminShell";
import { MediaManager } from "@/components/admin/MediaManager";

export const dynamic = "force-dynamic";

export default async function AdminMediaPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");

  const media = await prisma.media.findMany({
    orderBy: { createdAt: "desc" },
  });

  return (
    <AdminShell adminName={admin.name} adminEmail={admin.email}>
      <MediaManager initialMedia={media} />
    </AdminShell>
  );
}
