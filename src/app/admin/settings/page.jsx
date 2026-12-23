import React from "react";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { getWebsiteSettings } from "@/lib/queries";
import { AdminShell } from "@/components/admin/AdminShell";
import { SettingsManager } from "@/components/admin/SettingsManager";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");

  const s = await getWebsiteSettings();

  return (
    <AdminShell adminName={admin.name} adminEmail={admin.email}>
      <SettingsManager
        initialSettings={{
          firmName: s.firmName,
          tagline: s.tagline,
          locationsLabel: s.locationsLabel,
          officesJson: s.officesJson,
          primaryAddress: s.primaryAddress,
          primaryPhone: s.primaryPhone,
          primaryEmail: s.primaryEmail,
          officeHours: s.officeHours,
          heroHeadline: s.heroHeadline,
          heroAccentWord: s.heroAccentWord,
          heroSubheadline: s.heroSubheadline,
          heroIntro: s.heroIntro,
          aboutEyebrow: s.aboutEyebrow,
          aboutHeadline: s.aboutHeadline,
          aboutSummary: s.aboutSummary,
          aboutStory: s.aboutStory,
          aboutPhilosophy: s.aboutPhilosophy,
          aboutMission: s.aboutMission,
          aboutValues: s.aboutValues,
          aboutApproach: s.aboutApproach,
          aboutCommitment: s.aboutCommitment,
          aboutStandards: s.aboutStandards,
          whyChooseJson: s.whyChooseJson,
          careersEyebrow: s.careersEyebrow,
          careersHeadline: s.careersHeadline,
          careersSummary: s.careersSummary,
          officesCtaHeadline: s.officesCtaHeadline,
          officesCtaSummary: s.officesCtaSummary,
          footerNotice: s.footerNotice,
          socialLinksJson: s.socialLinksJson,
        }}
      />
    </AdminShell>
  );
}
