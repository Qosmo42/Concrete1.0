import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { PublicShell } from "@/components/layout/PublicShell";
import {
  CrescentButton,
  EditorialEyebrow,
  IsometricCubePattern,
} from "@/components/ui/GeometricMotifs";
import { prisma } from "@/lib/prisma";
import { formatEditorialDate, parseJsonArray } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const area = await prisma.practiceArea.findFirst({
    where: { slug, isPublished: true },
    select: { name: true, summary: true },
  });
  if (!area) return { title: "Practice Area Not Found" };
  return {
    title: area.name,
    description: area.summary,
  };
}

export default async function PracticeAreaDetailPage({ params }) {
  const { slug } = await params;

  const area = await prisma.practiceArea.findFirst({
    where: { slug, isPublished: true },
    include: {
      lawyers: {
        include: {
          lawyer: {
            include: { photo: true },
          },
        },
      },
      articles: {
        where: { isPublished: true },
        orderBy: { publishedAt: "desc" },
        take: 4,
        include: { category: true },
      },
    },
  });

  if (!area) notFound();

  const services = parseJsonArray(area.services, []);
  const clientNeeds = parseJsonArray(area.clientNeeds, []);
  const practitioners = area.lawyers
    .map((lp) => lp.lawyer)
    .filter((l) => l.isPublished);

  return (
    <PublicShell>
      {/* Header */}
      <section className="bg-[#001C48] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 pt-14 pb-12 sm:pt-20 sm:pb-16">
          <Link
            href="/practice-areas"
            className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#9AF4EE] hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All Practice Areas</span>
          </Link>

          <h1 className="mt-6 font-serif text-4xl sm:text-5xl lg:text-6xl font-normal max-w-3xl">
            {area.name}
          </h1>
          <p className="mt-5 max-w-2xl text-base sm:text-lg text-white/80">
            {area.summary}
          </p>
        </div>
        <IsometricCubePattern variant="hero" />
      </section>

      {/* Main Content */}
      <section className="bg-white py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-8 space-y-10">
            <div>
              <EditorialEyebrow label="Overview" />
              <p className="mt-4 text-base leading-relaxed text-[#384860] whitespace-pre-line">
                {area.overview}
              </p>
            </div>

            {services.length > 0 && (
              <div className="pt-8 border-t border-[#E5EEF4]">
                <h2 className="font-serif text-3xl text-[#001C48] font-medium">
                  Key Services
                </h2>
                <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {services.map((service) => (
                    <div
                      key={service}
                      className="p-4 bg-[#F7FAFC] border border-[#D7E5EE] flex items-start gap-3"
                    >
                      <CheckCircle2 className="w-5 h-5 text-[#00C2D1] shrink-0 mt-0.5" />
                      <span className="text-sm text-[#001C48] font-medium">{service}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {area.expertise && (
              <div className="pt-8 border-t border-[#E5EEF4]">
                <h2 className="font-serif text-3xl text-[#001C48] font-medium">
                  Relevant Legal Expertise
                </h2>
                <p className="mt-4 text-base leading-relaxed text-[#384860] whitespace-pre-line">
                  {area.expertise}
                </p>
              </div>
            )}

            {clientNeeds.length > 0 && (
              <div className="pt-8 border-t border-[#E5EEF4]">
                <h2 className="font-serif text-3xl text-[#001C48] font-medium">
                  Typical Client Mandates
                </h2>
                <ul className="mt-5 space-y-3">
                  {clientNeeds.map((need) => (
                    <li
                      key={need}
                      className="flex items-start gap-3 text-base text-[#384860]"
                    >
                      <ArrowRight className="w-4 h-4 text-[#00C2D1] shrink-0 mt-1.5" />
                      <span>{need}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {practitioners.length > 0 && (
              <div className="pt-8 border-t border-[#E5EEF4]">
                <h2 className="font-serif text-3xl text-[#001C48] font-medium">
                  Team Members in {area.name}
                </h2>
                <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {practitioners.map((person) => (
                    <Link
                      key={person.id}
                      href={`/people/${person.slug}`}
                      className="p-4 border border-[#D7E5EE] hover:border-[#00C2D1] flex items-center gap-4 transition-colors"
                    >
                      <div className="w-14 h-14 bg-[#001C48] shrink-0 overflow-hidden flex items-center justify-center text-[#9AF4EE] font-serif">
                        {person.photo ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={person.photo.url}
                            alt={person.photo.altText || person.fullName}
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          person.fullName.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div>
                        <p className="font-serif text-lg text-[#001C48]">
                          {person.fullName}
                        </p>
                        <p className="text-xs text-[#4B5B73]">{person.designation}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <aside className="lg:col-span-4 space-y-6">
            <div className="bg-[#00337A] text-white p-7">
              <h3 className="font-serif text-2xl font-normal">
                Discuss Your {area.name} Matter
              </h3>
              <p className="mt-3 text-sm text-white/80 leading-relaxed">
                Contact Crescent &amp; Co. to arrange a confidential discussion with our legal
                team.
              </p>
              <div className="mt-6">
                <CrescentButton
                  href={`/contact?practice=${encodeURIComponent(area.slug)}`}
                  variant="mint"
                  className="w-full"
                >
                  Make an Enquiry
                </CrescentButton>
              </div>
            </div>

            {area.articles.length > 0 && (
              <div className="bg-[#F7FAFC] border border-[#D7E5EE] p-6">
                <h3 className="font-serif text-xl text-[#001C48] font-medium">
                  Related Publications
                </h3>
                <div className="mt-4 divide-y divide-[#E5EEF4]">
                  {area.articles.map((art) => (
                    <Link
                      key={art.id}
                      href={`/insights/${art.slug}`}
                      className="block py-3.5 group"
                    >
                      <p className="text-[11px] uppercase tracking-wider text-[#738296]">
                        {art.category.name} &bull;{" "}
                        {formatEditorialDate(art.publishedAt || art.createdAt)}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-[#001C48] group-hover:text-[#00337A]">
                        {art.title}
                      </p>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </section>
    </PublicShell>
  );
}
