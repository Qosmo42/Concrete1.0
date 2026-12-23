import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, Phone, MapPin, Award, Briefcase, ArrowRight } from "lucide-react";
import { PublicShell } from "@/components/layout/PublicShell";
import { prisma } from "@/lib/prisma";
import { formatEditorialDate, parseJsonArray } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const lawyer = await prisma.lawyer.findFirst({
    where: { slug, isPublished: true },
    select: { fullName: true, designation: true, bio: true },
  });
  if (!lawyer) return { title: "Practitioner Not Found" };
  return {
    title: `${lawyer.fullName} — ${lawyer.designation}`,
    description: lawyer.bio.slice(0, 155),
  };
}

export default async function LawyerProfilePage({ params }) {
  const { slug } = await params;
  const lawyer = await prisma.lawyer.findFirst({
    where: { slug, isPublished: true },
    include: {
      photo: true,
      practiceAreas: {
        include: {
          practiceArea: true,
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

  if (!lawyer) notFound();

  const qualifications = parseJsonArray(lawyer.qualifications, []);
  const memberships = parseJsonArray(lawyer.memberships, []);
  const activePractices = lawyer.practiceAreas
    .map((p) => p.practiceArea)
    .filter((p) => p.isPublished);

  return (
    <PublicShell>
      {/* Profile Header */}
      <section className="bg-[#001C48] text-white py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-6 xl:px-8">
          <Link
            href="/people"
            className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#9AF4EE] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Our People</span>
          </Link>

          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-4">
              <div className="aspect-[4/4.5] max-w-sm bg-[#00337A] border border-white/15 overflow-hidden">
                {lawyer.photo ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={lawyer.photo.url}
                    alt={lawyer.photo.altText || lawyer.fullName}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
                    <span className="font-serif text-5xl text-[#9AF4EE]">
                      {lawyer.fullName
                        .split(" ")
                        .map((p) => p[0])
                        .slice(0, 2)
                        .join("")}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-8">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#18D2D8]">
                {lawyer.designation}
              </p>
              <h1 className="mt-3 font-serif text-4xl sm:text-5xl font-normal">
                {lawyer.fullName}
              </h1>

              {activePractices.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {activePractices.map((pa) => (
                    <Link
                      key={pa.id}
                      href={`/practice-areas/${pa.slug}`}
                      className="px-3 py-1 bg-[#00337A] border border-[#18D2D8]/40 text-xs text-[#9AF4EE] hover:bg-[#00439E]"
                    >
                      {pa.name}
                    </Link>
                  ))}
                </div>
              )}

              <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-white/15 text-sm text-white/85">
                {lawyer.email && (
                  <a
                    href={`mailto:${lawyer.email}`}
                    className="inline-flex items-center gap-2 hover:text-[#9AF4EE]"
                  >
                    <Mail className="w-4 h-4 text-[#18D2D8] shrink-0" />
                    <span className="truncate">{lawyer.email}</span>
                  </a>
                )}
                {lawyer.phone && (
                  <a
                    href={`tel:${lawyer.phone.replace(/\s+/g, "")}`}
                    className="inline-flex items-center gap-2 hover:text-[#9AF4EE]"
                  >
                    <Phone className="w-4 h-4 text-[#18D2D8] shrink-0" />
                    <span>{lawyer.phone}</span>
                  </a>
                )}
                {lawyer.location && (
                  <div className="inline-flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#18D2D8] shrink-0" />
                    <span>{lawyer.location}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Biography, Experience, Qualifications */}
      <section className="bg-white py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-8 space-y-10">
            <div>
              <h2 className="font-serif text-3xl text-[#001C48] font-medium">
                Biography
              </h2>
              <div className="mt-4 text-base leading-relaxed text-[#384860] whitespace-pre-line">
                {lawyer.bio}
              </div>
            </div>

            {lawyer.experience && (
              <div className="pt-8 border-t border-[#E5EEF4]">
                <div className="flex items-center gap-2.5">
                  <Briefcase className="w-5 h-5 text-[#00C2D1]" />
                  <h2 className="font-serif text-3xl text-[#001C48] font-medium">
                    Relevant Experience
                  </h2>
                </div>
                <div className="mt-4 text-base leading-relaxed text-[#384860] whitespace-pre-line">
                  {lawyer.experience}
                </div>
              </div>
            )}

            {lawyer.articles.length > 0 && (
              <div className="pt-8 border-t border-[#E5EEF4]">
                <h2 className="font-serif text-2xl text-[#001C48] font-medium">
                  Publications by {lawyer.fullName}
                </h2>
                <div className="mt-5 space-y-4">
                  {lawyer.articles.map((art) => (
                    <Link
                      key={art.id}
                      href={`/insights/${art.slug}`}
                      className="block p-5 border border-[#D7E5EE] hover:border-[#00C2D1] transition-colors"
                    >
                      <p className="text-[11px] uppercase tracking-wider text-[#738296]">
                        {art.category.name} &bull; {formatEditorialDate(art.publishedAt || art.createdAt)}
                      </p>
                      <p className="mt-1.5 font-serif text-lg text-[#001C48]">
                        {art.title}
                      </p>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          <aside className="lg:col-span-4 space-y-6">
            {qualifications.length > 0 && (
              <div className="bg-[#F7FAFC] border border-[#D7E5EE] p-6">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-[#00C2D1]" />
                  <h3 className="font-serif text-xl text-[#001C48] font-medium">
                    Qualifications
                  </h3>
                </div>
                <ul className="mt-4 space-y-2.5 text-sm text-[#4B5B73]">
                  {qualifications.map((q) => (
                    <li key={q} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00C2D1] mt-2 shrink-0" />
                      <span>{q}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {memberships.length > 0 && (
              <div className="bg-[#F7FAFC] border border-[#D7E5EE] p-6">
                <h3 className="font-serif text-xl text-[#001C48] font-medium">
                  Professional Memberships
                </h3>
                <ul className="mt-4 space-y-2.5 text-sm text-[#4B5B73]">
                  {memberships.map((m) => (
                    <li key={m} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00337A] mt-2 shrink-0" />
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="bg-[#001C48] text-white p-6">
              <h3 className="font-serif text-xl">Instruct Our Team</h3>
              <p className="mt-2 text-sm text-white/75">
                Speak with Crescent &amp; Co. regarding a new mandate or advisory enquiry.
              </p>
              <Link
                href="/contact"
                className="mt-5 inline-flex items-center gap-2 px-5 py-3 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4]"
              >
                <span>Request Consultation</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </aside>
        </div>
      </section>
    </PublicShell>
  );
}
