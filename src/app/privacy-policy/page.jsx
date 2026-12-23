import React from "react";
import { PublicShell } from "@/components/layout/PublicShell";
import { EditorialEyebrow } from "@/components/ui/GeometricMotifs";
import { getWebsiteSettings } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Privacy Policy",
  description: "Privacy and data protection policy of Crescent & Co.",
};

export default async function PrivacyPolicyPage() {
  const settings = await getWebsiteSettings();

  return (
    <PublicShell>
      <section className="bg-[#001C48] text-white py-14 sm:py-20">
        <div className="max-w-4xl mx-auto px-6 xl:px-8">
          <EditorialEyebrow label="Legal Notice" tone="light" />
          <h1 className="mt-4 font-serif text-4xl sm:text-5xl font-normal">
            Privacy Policy
          </h1>
        </div>
      </section>

      <section className="bg-white py-14 sm:py-20">
        <div className="max-w-4xl mx-auto px-6 xl:px-8 crescent-prose">
          <p>
            {settings.firmName} (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;the Firm&rdquo;) is
            committed to safeguarding personal data entrusted to us by prospective clients,
            visitors, and subscribers.
          </p>
          <h2>1. Information We Collect</h2>
          <p>
            When you submit an enquiry through our contact form or subscribe to legal
            briefings, we collect the contact information you voluntarily provide—such as
            your name, email address, telephone number, organisation, and the substance of
            your enquiry.
          </p>
          <h2>2. How We Use Information</h2>
          <p>
            We process submitted information strictly to respond to consultation enquiries,
            conduct conflict-of-interest checks, deliver requested legal publications, and
            comply with applicable legal and regulatory duties.
          </p>
          <h2>3. Confidentiality &amp; Security</h2>
          <p>
            We maintain technical and organisational safeguards to prevent unauthorised
            access, disclosure, or alteration of data. Please refrain from transmitting
            privileged documents before a formal engagement is confirmed.
          </p>
          <h2>4. Contact Regarding Data Privacy</h2>
          <p>
            To exercise access, correction, or deletion rights regarding your data, contact
            us at{" "}
            <a href={`mailto:${settings.primaryEmail}`}>{settings.primaryEmail}</a>.
          </p>
        </div>
      </section>
    </PublicShell>
  );
}
