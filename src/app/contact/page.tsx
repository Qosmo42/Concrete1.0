import type { Metadata } from "next";
import { ContactSection } from "@/components/ContactSection";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Contact Us" };

export default function ContactPage() {
  return (
    <>
      <PageHeader eyebrow="Get in Touch" title="Contact Us">
        Call, message or email us, or send a message using the form below.
      </PageHeader>
      <ContactSection />
    </>
  );
}
