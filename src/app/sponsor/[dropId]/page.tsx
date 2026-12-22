import React from "react";
import { notFound } from "next/navigation";
import { safeLoadDropById } from "@/lib/demo-store";
import ParentSponsorCheckout from "@/components/ParentSponsorCheckout";

export const dynamic = "force-dynamic";

export default async function SponsorDropPage({
  params,
}: {
  params: Promise<{ dropId: string }>;
}) {
  const { dropId } = await params;
  const drop = await safeLoadDropById(dropId);

  if (!drop) {
    notFound();
  }

  return <ParentSponsorCheckout initialDrop={drop} />;
}
