import React from "react";
import { getPublishedPracticeAreas, getWebsiteSettings } from "@/lib/queries";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";

export async function PublicShell({ children }) {
  const [settings, practiceAreas] = await Promise.all([
    getWebsiteSettings(),
    getPublishedPracticeAreas(),
  ]);

  const practiceNav = practiceAreas.map((p) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    summary: p.summary,
  }));

  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader
        locationsLabel={settings.locationsLabel}
        offices={settings.offices}
        practiceAreas={practiceNav}
      />
      <main className="flex-1">{children}</main>
      <SiteFooter
        firmName={settings.firmName}
        locationsLabel={settings.locationsLabel}
        primaryAddress={settings.primaryAddress}
        primaryPhone={settings.primaryPhone}
        primaryEmail={settings.primaryEmail}
        footerNotice={settings.footerNotice}
        socialLinks={settings.socialLinks}
        practiceAreas={practiceNav}
      />
    </div>
  );
}
