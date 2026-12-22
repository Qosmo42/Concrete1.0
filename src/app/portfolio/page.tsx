import type { Metadata } from "next";
import { PortfolioGrid } from "@/components/PortfolioGrid";
import { PageHeader } from "@/components/ui";
import { CtaBanner } from "@/components/HomeSections";

export const metadata: Metadata = { title: "Portfolio" };

export default function PortfolioPage() {
  return (
    <>
      <PageHeader eyebrow="Portfolio" title="Professional Portfolio">
        A showcase of civil engineering, construction, and infrastructure-related project experience built through decades of
        practical industry involvement.
      </PageHeader>
      <section className="section" aria-label="Project portfolio">
        <div className="container-x">
          <PortfolioGrid />
        </div>
      </section>
      <CtaBanner />
    </>
  );
}
