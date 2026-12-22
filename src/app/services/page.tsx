import type { Metadata } from "next";
import { CtaBanner } from "@/components/HomeSections";
import { SectorsSection, ServiceRows } from "@/components/ServiceRows";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Services" };

export default function ServicesPage() {
  return (
    <>
      <PageHeader eyebrow="Our Services" title="Comprehensive Civil Engineering & Building Consultancy">
        From initial project planning to construction supervision and cost estimation, we offer practical civil engineering
        consultancy solutions to support successful construction projects.
      </PageHeader>
      <ServiceRows />
      <SectorsSection />
      <CtaBanner />
    </>
  );
}
