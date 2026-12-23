import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PublicShell } from "@/components/layout/PublicShell";
import {
  CrescentButton,
  EditorialEyebrow,
  IsometricCubePattern,
} from "@/components/ui/GeometricMotifs";
import { getPublishedPracticeAreas } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Practice Areas",
  description:
    "Explore Crescent & Co.'s legal practice areas across corporate, commercial, real estate, technology, and dispute resolution.",
};

export default async function PracticeAreasPage() {
  const practiceAreas = await getPublishedPracticeAreas();

  return (
    <PublicShell>
      <section className="bg-[#001C48] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 pt-16 pb-12 sm:pt-24 sm:pb-16">
          <EditorialEyebrow label="Capabilities" tone="light" />
          <h1 className="mt-5 font-serif text-4xl sm:text-5xl lg:text-6xl font-normal max-w-3xl">
            Solutions across the spectrum of legal services
          </h1>
          <p className="mt-5 max-w-2xl text-base text-white/80">
            Our practice areas are structured around the commercial, regulatory, and personal
            priorities of our clients.
          </p>
        </div>
        <IsometricCubePattern variant="hero" />
      </section>

      <section className="bg-white py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-6 xl:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {practiceAreas.map((area, idx) => (
              <Link
                key={area.id}
                href={`/practice-areas/${area.slug}`}
                className="group p-8 sm:p-10 bg-[#F7FAFC] border border-[#D7E5EE] hover:border-[#00C2D1] hover:bg-white transition-all flex flex-col justify-between"
              >
                <div>
                  <span className="text-xs font-semibold tracking-[0.22em] text-[#00C2D1]">
                    0{idx + 1}
                  </span>
                  <h2 className="mt-3 font-serif text-2xl sm:text-3xl text-[#001C48] group-hover:text-[#00337A]">
                    {area.name}
                  </h2>
                  <p className="mt-4 text-sm sm:text-base leading-relaxed text-[#4B5B73]">
                    {area.summary}
                  </p>

                  {area.servicesList.length > 0 && (
                    <ul className="mt-5 space-y-1.5 text-sm text-[#384860]">
                      {area.servicesList.slice(0, 3).map((service) => (
                        <li key={service} className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 bg-[#00C2D1] rounded-full mt-2 shrink-0" />
                          <span>{service}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="mt-8 pt-4 border-t border-[#E2EDF4] flex items-center justify-between text-sm font-semibold text-[#001C48]">
                  <span>Explore {area.name}</span>
                  <ArrowRight className="w-4 h-4 text-[#00C2D1] transition-transform group-hover:translate-x-1" />
                </div>
              </Link>
            ))}
          </div>

          <div className="mt-14 bg-[#00337A] text-white p-8 sm:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <h2 className="font-serif text-2xl sm:text-3xl font-normal">
                Need tailored legal advice for an upcoming matter?
              </h2>
              <p className="mt-2 text-sm sm:text-base text-white/80">
                Speak directly with our team to discuss scope, strategy, and representation.
              </p>
            </div>
            <CrescentButton href="/contact" variant="mint" className="shrink-0">
              Schedule a Consultation
            </CrescentButton>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
