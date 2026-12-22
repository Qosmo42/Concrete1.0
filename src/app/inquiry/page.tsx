import type { Metadata } from "next";
import { Suspense } from "react";
import { FAQ } from "@/components/FAQ";
import { InquiryForm, InquiryFormFromUrl } from "@/components/Forms";
import { PageHeader, SectionHeading } from "@/components/ui";

export const metadata: Metadata = { title: "Make an Inquiry" };

export default function InquiryPage() {
  return (
    <>
      <PageHeader eyebrow="Make an Inquiry" title="Tell Us About Your Project">
        Have a civil engineering or construction project in mind? Share your requirements with us, and let&apos;s discuss how
        our civil engineering consultancy services can support your plans.
      </PageHeader>

      <section id="inquiry-form" className="section" aria-label="Inquiry form">
        <div className="container-x">
          <div className="card mx-auto max-w-4xl p-6 sm:p-10">
            {/* The ?service= value is read in the browser, so this page stays statically generated. */}
            <Suspense fallback={<InquiryForm />}>
              <InquiryFormFromUrl />
            </Suspense>
          </div>
        </div>
      </section>

      <section className="section bg-mist" aria-label="Frequently asked questions">
        <div className="container-x">
          <SectionHeading eyebrow="FAQ" title="Frequently Asked Questions" center />
          <div className="mt-10">
            <FAQ />
          </div>
        </div>
      </section>
    </>
  );
}
