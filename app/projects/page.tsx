import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import ProjectGrid from "@/components/ProjectGrid";
import { projects } from "@/lib/data";

export const metadata: Metadata = {
  title: "Projects",
  description: "Homes, boutique hotels and workspaces designed by Maison Sorel.",
};

export default function ProjectsPage() {
  return (
    <>
      <PageHero
        eyebrow="Portfolio"
        title={
          <>
            Spaces we&rsquo;ve <span className="accent">shaped</span>
          </>
        }
        intro="A selection of recent homes, hotels and studios — each one composed around the people who live and work in it."
      >
        <p className="text-sm text-stone">
          {projects.length} projects · 2023 – {new Date().getFullYear()}
        </p>
      </PageHero>

      <section className="container-x">
        <ProjectGrid items={projects} />
      </section>
    </>
  );
}
