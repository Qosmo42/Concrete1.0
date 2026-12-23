import React from "react";
import { PublicShell } from "@/components/layout/PublicShell";
import { EditorialEyebrow } from "@/components/ui/GeometricMotifs";
import { getWebsiteSettings } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Terms of Use",
  description: "Terms of use and legal disclaimers for Crescent & Co.",
};

export default async function TermsOfUsePage() {
  const settings = await getWebsiteSettings();

  return (
    <PublicShell>
      <section className="bg-[#001C48] text-white py-14 sm:py-20">
        <div className="max-w-4xl mx-auto px-6 xl:px-8">
          <EditorialEyebrow label="Legal Notice" tone="light" />
          <h1 className="mt-4 font-serif text-4xl sm:text-5xl font-normal">
            Terms of Use
          </h1>
        </div>
      </section>

      <section className="bg-white py-14 sm:py-20">
        <div className="max-w-4xl mx-auto px-6 xl:px-8 crescent-prose">
          <p>
            By accessing this website operated by {settings.firmName}, you agree to the
            following terms of use.
          </p>
          <h2>1. No Legal Advice or Attorney-Client Relationship</h2>
          <p>
            Articles, briefings, and practice summaries published on this website are
            provided for general informational purposes only and do not constitute formal
            legal advice. Viewing this site or submitting an initial contact form does not
            create an attorney-client relationship until formal engagement terms are agreed.
          </p>
          <h2>2. Intellectual Property</h2>
          <p>
            All editorial content, legal briefings, trademarks, and design materials on this
            site are the property of {settings.firmName} unless otherwise stated and may not
            be reproduced commercially without written permission.
          </p>
          <h2>3. Limitation of Liability</h2>
          <p>
            While we endeavour to ensure accuracy and currency across all publications,
            statutory and judicial developments occur continually. You should seek specific
            counsel before relying on any material published here.
          </p>
        </div>
      </section>
    </PublicShell>
  );
}
