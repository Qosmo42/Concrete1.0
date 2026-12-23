import React from "react";
import { PublicShell } from "@/components/layout/PublicShell";
import {
  EditorialEyebrow,
  IsometricCubePattern,
} from "@/components/ui/GeometricMotifs";
import { PeopleDirectoryClient } from "@/components/people/PeopleDirectoryClient";
import { getPublishedLawyers, getPublishedPracticeAreas } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Our People",
  description:
    "Meet the partners, counsel, and legal practitioners at Crescent & Co.",
};

export default async function PeoplePage({ searchParams }) {
  const params = await searchParams;
  const [lawyers, practiceAreas] = await Promise.all([
    getPublishedLawyers(),
    getPublishedPracticeAreas(),
  ]);

  const cardData = lawyers.map((l) => ({
    id: l.id,
    fullName: l.fullName,
    slug: l.slug,
    designation: l.designation,
    bio: l.bio,
    location: l.location,
    photoUrl: l.photo?.url ?? null,
    photoAlt: l.photo?.altText || l.fullName,
    practiceAreas: l.practiceAreaList.map((pa) => ({
      id: pa.id,
      name: pa.name,
      slug: pa.slug,
    })),
  }));

  return (
    <PublicShell>
      <section className="bg-[#001C48] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 pt-16 pb-12 sm:pt-24 sm:pb-16">
          <EditorialEyebrow label="Our People" tone="light" />
          <h1 className="mt-5 font-serif text-4xl sm:text-5xl lg:text-6xl font-normal max-w-3xl">
            Legal counsel defined by depth and clarity
          </h1>
          <p className="mt-5 max-w-2xl text-base text-white/80">
            Search our directory by name, practice area, or professional designation.
          </p>
        </div>
        <IsometricCubePattern variant="hero" />
      </section>

      <section className="bg-white py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-6 xl:px-8">
          <PeopleDirectoryClient
            lawyers={cardData}
            practiceAreas={practiceAreas.map((p) => ({
              id: p.id,
              name: p.name,
              slug: p.slug,
            }))}
            initialQuery={params.q || ""}
            initialPractice={params.practice || ""}
            initialPosition={params.position || ""}
          />
        </div>
      </section>
    </PublicShell>
  );
}
