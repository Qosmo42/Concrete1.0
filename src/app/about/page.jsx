import React from "react";
import { PublicShell } from "@/components/layout/PublicShell";
import {
  CrescentButton,
  EditorialEyebrow,
  IsometricCubePattern,
} from "@/components/ui/GeometricMotifs";
import { getMediaSlots, getWebsiteSettings } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "About the Firm",
  description:
    "Learn about Crescent & Co., our story, legal philosophy, mission, values, client commitment, and professional standards.",
};

export default async function AboutPage() {
  const [settings, mediaSlots] = await Promise.all([
    getWebsiteSettings(),
    getMediaSlots(),
  ]);

  const aboutImg = mediaSlots["about"];

  return (
    <PublicShell>
      {/* Page Hero */}
      <section className="relative bg-[#001C48] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 pt-16 pb-12 sm:pt-24 sm:pb-16">
          <EditorialEyebrow label={settings.aboutEyebrow} tone="light" />
          <h1 className="mt-5 font-serif text-4xl sm:text-5xl lg:text-6xl leading-[1.1] max-w-3xl font-normal">
            {settings.aboutHeadline}
          </h1>
          <p className="mt-6 max-w-2xl text-base sm:text-lg leading-relaxed text-white/80">
            {settings.aboutSummary}
          </p>
        </div>
        <IsometricCubePattern variant="hero" />
      </section>

      {/* Firm Overview & Story */}
      <section id="story" className="bg-white py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <EditorialEyebrow label="Our Story" />
            <h2 className="font-serif text-3xl sm:text-4xl text-[#001C48] font-medium">
              Independent judgment, modern execution
            </h2>
            <p className="text-base leading-relaxed text-[#4B5B73] whitespace-pre-line">
              {settings.aboutStory}
            </p>
            <div className="pt-4 border-t border-[#E5EEF4]">
              <h3 className="font-serif text-2xl text-[#001C48] font-medium">
                Our Philosophy
              </h3>
              <p className="mt-3 text-base leading-relaxed text-[#4B5B73] whitespace-pre-line">
                {settings.aboutPhilosophy}
              </p>
            </div>
          </div>

          <div className="lg:col-span-6">
            {aboutImg ? (
              <div className="overflow-hidden border border-[#D7E5EE] bg-[#001C48]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={aboutImg.url}
                  alt={aboutImg.altText}
                  className="w-full h-[380px] sm:h-[460px] object-cover"
                />
              </div>
            ) : (
              <div className="bg-[#00337A] text-white p-10 sm:p-14 border-l-4 border-[#00C2D1]">
                <p className="text-xs uppercase tracking-[0.22em] text-[#9AF4EE] font-semibold">
                  Our Mission
                </p>
                <p className="mt-4 font-serif text-2xl sm:text-3xl leading-snug">
                  {settings.aboutMission}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Mission & Values */}
      <section id="values" className="bg-[#F7FAFC] py-16 sm:py-24 border-y border-[#E5EEF4]">
        <div className="max-w-7xl mx-auto px-6 xl:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-4">
              <EditorialEyebrow label="Mission & Values" />
              <h2 className="mt-4 font-serif text-3xl sm:text-4xl text-[#001C48] font-medium">
                Principles that guide every instruction
              </h2>
              <p className="mt-4 text-sm sm:text-base leading-relaxed text-[#4B5B73]">
                {settings.aboutMission}
              </p>
            </div>

            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
              {settings.values.map((val, idx) => (
                <div
                  key={val.title}
                  className="bg-white p-7 border border-[#D7E5EE] hover:border-[#00C2D1] transition-colors"
                >
                  <span className="text-xs font-semibold tracking-[0.2em] text-[#00C2D1]">
                    0{idx + 1}
                  </span>
                  <h3 className="mt-3 font-serif text-xl text-[#001C48] font-medium">
                    {val.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#4B5B73]">
                    {val.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Approach, Commitment & Professional Standards */}
      <section id="commitment" className="bg-white py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 grid grid-cols-1 md:grid-cols-3 gap-10">
          <div className="p-8 bg-[#F7FAFC] border-t-2 border-[#001C48]">
            <h3 className="font-serif text-2xl text-[#001C48] font-medium">
              Our Approach to Legal Practice
            </h3>
            <p className="mt-4 text-sm sm:text-base leading-relaxed text-[#4B5B73] whitespace-pre-line">
              {settings.aboutApproach}
            </p>
          </div>

          <div className="p-8 bg-[#F7FAFC] border-t-2 border-[#00C2D1]">
            <h3 className="font-serif text-2xl text-[#001C48] font-medium">
              Our Commitment to Clients
            </h3>
            <p className="mt-4 text-sm sm:text-base leading-relaxed text-[#4B5B73] whitespace-pre-line">
              {settings.aboutCommitment}
            </p>
          </div>

          <div id="standards" className="p-8 bg-[#001C48] text-white border-t-2 border-[#9AF4EE]">
            <h3 className="font-serif text-2xl font-medium">
              Professional Standards
            </h3>
            <p className="mt-4 text-sm sm:text-base leading-relaxed text-white/80 whitespace-pre-line">
              {settings.aboutStandards}
            </p>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-6 xl:px-8 mt-14 flex flex-wrap items-center gap-4">
          <CrescentButton href="/practice-areas" variant="mint">
            Explore Practice Areas
          </CrescentButton>
          <CrescentButton href="/people" variant="outline">
            Meet Our People
          </CrescentButton>
          <CrescentButton href="/contact" variant="navy">
            Contact Us
          </CrescentButton>
        </div>
      </section>
    </PublicShell>
  );
}
