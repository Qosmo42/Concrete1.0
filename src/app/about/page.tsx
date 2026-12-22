import type { Metadata } from "next";
import { About } from "@/components/About";
import { ApproachSection, CtaBanner, WhyClientsSection } from "@/components/HomeSections";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "About Us" };

export default function AboutPage() {
  return (
    <>
      <PageHeader eyebrow="About Us" title="Nearly Four Decades of Civil Engineering Experience">
        Meet the Civil Engineer behind the consultancy and the principles that guide our work.
      </PageHeader>
      <About />
      <div className="bg-mist">
        <WhyClientsSection />
      </div>
      <ApproachSection />
      <CtaBanner />
    </>
  );
}
