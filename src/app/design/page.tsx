import type { Metadata } from "next";
import { DesignSection } from "@/components/DesignSection";
import { CtaBanner } from "@/components/HomeSections";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Design & Consultation" };

export default function DesignPage() {
  return (
    <>
      <PageHeader eyebrow="Design & Consultation" title="Design, Drawings & Engineering Consultation">
        AutoCAD drawings, technical drawing preparation and practical engineering consultation.
      </PageHeader>
      <DesignSection />
      <CtaBanner />
    </>
  );
}
