import React from "react";
import Link from "next/link";
import { ArrowRight, ShieldCheck, Globe2, Scale, BookMarked } from "lucide-react";
import { PublicShell } from "@/components/layout/PublicShell";
import {
  AngledGradientAccent,
  CrescentButton,
  DiamondPortraitFrame,
  EditorialEyebrow,
  IsometricCubePattern,
} from "@/components/ui/GeometricMotifs";
import { EditorialMedia } from "@/components/ui/EditorialMedia";
import { LawyerSearchBand } from "@/components/home/LawyerSearchBand";
import { InsightsCarousel } from "@/components/home/InsightsCarousel";
import {
  getMediaSlots,
  getPublishedArticles,
  getPublishedLawyers,
  getPublishedPracticeAreas,
  getWebsiteSettings,
} from "@/lib/queries";
import { formatEditorialDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [settings, practiceAreas, lawyers, mediaSlots, newsRes, knowledgeRes, videoRes] =
    await Promise.all([
      getWebsiteSettings(),
      getPublishedPracticeAreas(),
      getPublishedLawyers(),
      getMediaSlots(),
      getPublishedArticles({ take: 2 }),
      getPublishedArticles({ take: 6 }),
      getPublishedArticles({ articleType: "VIDEO_INSIGHT", take: 8 }),
    ]);

  const latestNews = newsRes.items;
  const knowledgeArticles = knowledgeRes.items.slice(0, 3);
  const carouselItems = videoRes.items.map((art) => ({
    id: art.id,
    title: art.title,
    slug: art.slug,
    articleType: art.articleType,
    videoUrl: art.videoUrl,
    dateLabel: formatEditorialDate(art.publishedAt || art.createdAt),
    categoryName: art.category.name,
    imageUrl: art.featuredImage?.url ?? null,
    imageAlt: art.featuredImage?.altText || art.title,
  }));

  const featuredLawyer = lawyers.find((l) => l.isFeatured) || lawyers[0] || null;
  const designations = Array.from(new Set(lawyers.map((l) => l.designation))).sort();
  const locationTokens = settings.locationsLabel
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);

  const heroImage = mediaSlots["hero"];
  const aboutImage = mediaSlots["about"];
  const capabilitiesBg = mediaSlots["capabilities_bg"];
  const sectorsImage = mediaSlots["sectors"];
  const peopleBannerImg = mediaSlots["people_banner"];
  const careersImg = mediaSlots["careers"];
  const officesBannerImg = mediaSlots["offices_banner"];

  const whyIcons = [ShieldCheck, Globe2, Scale, BookMarked];

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LegalService",
    name: settings.firmName,
    description: settings.heroIntro,
    url: siteUrl,
    telephone: settings.primaryPhone,
    email: settings.primaryEmail,
    address: {
      "@type": "PostalAddress",
      streetAddress: settings.primaryAddress,
    },
  };

  return (
    <PublicShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* 1. HERO SECTION */}
      <section className="relative bg-[#001C48] text-white overflow-hidden">
        {heroImage ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={heroImage.url}
              alt={heroImage.altText}
              className="absolute inset-0 w-full h-full object-cover opacity-30"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-[#001C48]/85 via-[#001C48]/80 to-[#001C48]"
            />
          </>
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(0,76,153,0.38),transparent_68%)]"
          />
        )}

        <div className="relative z-10 max-w-5xl mx-auto px-6 xl:px-8 pt-20 pb-12 sm:pt-28 sm:pb-16 text-center">
          <h1 className="font-serif text-5xl sm:text-6xl md:text-7xl leading-[1.08] font-normal tracking-tight animate-fade-up">
            {settings.heroHeadline}{" "}
            <span className="italic text-[#18D2D8] font-normal">
              {settings.heroAccentWord}
            </span>
          </h1>

          <p className="mt-6 text-lg sm:text-xl md:text-2xl text-white/95 font-normal">
            {settings.heroSubheadline}
          </p>

          <p className="mt-5 max-w-2xl mx-auto text-sm sm:text-base leading-relaxed text-white/75">
            {settings.heroIntro}
          </p>

          {/* Primary CTAs */}
          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <CrescentButton href="/practice-areas" variant="mint">
              Explore Practice Areas
            </CrescentButton>
            <Link
              href="/contact"
              className="inline-flex items-center gap-3 px-6 py-3.5 border border-[#18D2D8]/60 text-sm font-semibold text-white hover:bg-white/10 transition-colors"
            >
              <span>Schedule a Consultation</span>
              <ArrowRight className="w-4 h-4 text-[#18D2D8]" />
            </Link>
          </div>

          {/* Locations bar matching reference */}
          {locationTokens.length > 0 && (
            <div className="mt-10 flex flex-wrap items-center justify-center gap-5 font-serif text-base sm:text-lg text-[#18D2D8]">
              {locationTokens.map((loc, idx) => (
                <React.Fragment key={loc}>
                  {idx > 0 && <span className="text-white/25 font-sans">|</span>}
                  <Link
                    href={`/contact?office=${encodeURIComponent(loc.toLowerCase())}`}
                    className="hover:text-[#9AF4EE] transition-colors"
                  >
                    {loc}
                  </Link>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>

        {/* Signature Geometric Isometric Wireframe Divider */}
        <div className="relative z-10 w-full mt-2">
          <IsometricCubePattern variant="hero" />
        </div>
      </section>

      {/* 2. LATEST NEWS SECTION */}
      <section className="bg-white py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-6 xl:px-8">
          <h2 className="font-serif text-3xl sm:text-4xl text-[#001C48] font-medium">
            Latest News
          </h2>

          {latestNews.length > 0 ? (
            <div className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-10">
              {latestNews.map((item) => (
                <Link
                  key={item.id}
                  href={`/insights/${item.slug}`}
                  className="group grid grid-cols-1 sm:grid-cols-12 gap-5 items-start"
                >
                  <div className="sm:col-span-5">
                    <EditorialMedia
                      src={item.featuredImage?.url}
                      alt={item.featuredImage?.altText || item.title}
                      label={item.category.name}
                      aspectClass="aspect-[16/10]"
                    />
                  </div>
                  <div className="sm:col-span-7">
                    <p className="text-[11px] tracking-[0.16em] uppercase text-[#738296] font-medium">
                      {formatEditorialDate(item.publishedAt || item.createdAt)}
                    </p>
                    <h3 className="mt-2 text-lg sm:text-xl font-semibold leading-snug text-[#001C48] group-hover:text-[#00337A] transition-colors">
                      {item.title}
                    </h3>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-6 text-sm text-[#4B5B73]">
              No publications have been published yet. Add announcements and articles in the Administrator Dashboard.
            </p>
          )}

          <div className="mt-10">
            <CrescentButton href="/insights" variant="mint">
              View all news
            </CrescentButton>
          </div>
        </div>
      </section>

      {/* 3. ABOUT US SPLIT SECTION */}
      <section className="relative bg-[#F7FAFC] border-t border-[#E5EEF4] overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-2">
          <div className="relative px-6 sm:px-12 xl:px-20 py-16 sm:py-24 flex flex-col justify-center bg-white">
            <EditorialEyebrow label={settings.aboutEyebrow} />
            <h2 className="mt-5 font-serif text-3xl sm:text-4xl lg:text-5xl leading-[1.12] text-[#001C48] font-medium">
              {settings.aboutHeadline}
            </h2>
            <p className="mt-6 text-base leading-relaxed text-[#4B5B73] max-w-xl">
              {settings.aboutSummary}
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <CrescentButton href="/about" variant="mint">
                Who we are
              </CrescentButton>
              <CrescentButton href="/about#standards" variant="outline">
                Our Standards
              </CrescentButton>
            </div>
            <AngledGradientAccent />
          </div>

          <div className="relative min-h-[340px] lg:min-h-[520px] bg-[#001C48]">
            {aboutImage ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={aboutImage.url}
                alt={aboutImage.altText}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full min-h-[340px] flex flex-col justify-between p-10 sm:p-14 bg-gradient-to-br from-[#001C48] via-[#00285E] to-[#003E8C] text-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs tracking-[0.25em] uppercase text-[#9AF4EE]">
                    {settings.firmName}
                  </span>
                  <span className="h-px w-16 bg-[#18D2D8]/60" />
                </div>
                <div className="my-auto py-8">
                  <p className="font-serif italic text-2xl sm:text-3xl text-[#9AF4EE]">
                    &ldquo;{settings.aboutMission}&rdquo;
                  </p>
                </div>
                <div className="flex items-center justify-between text-xs text-white/60 uppercase tracking-[0.2em]">
                  <span>Discretion</span>
                  <span>Commercial Clarity</span>
                  <span>Rigour</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. CAPABILITIES / PRACTICE AREAS SECTION */}
      <section className="relative bg-[#00337A] text-white py-20 sm:py-24 overflow-hidden">
        {capabilitiesBg ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={capabilitiesBg.url}
              alt={capabilitiesBg.altText}
              className="absolute inset-0 w-full h-full object-cover opacity-20"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#001C48]/95 via-[#00337A]/88 to-[#00296B]/90"
            />
          </>
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_80%_30%,rgba(24,210,216,0.16),transparent_55%)]"
          />
        )}

        <div className="relative z-10 max-w-7xl mx-auto px-6 xl:px-8">
          <EditorialEyebrow label="Capabilities" tone="light" />
          <h2 className="mt-5 font-serif text-3xl sm:text-4xl lg:text-5xl leading-tight max-w-xl font-medium">
            Solutions across the spectrum of legal services
          </h2>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-x-10">
            {practiceAreas.map((area) => (
              <Link
                key={area.id}
                href={`/practice-areas/${area.slug}`}
                className="group flex items-center justify-between py-5 px-4 border-b border-white/15 hover:bg-[#004A99]/70 transition-colors"
              >
                <span className="font-serif text-xl sm:text-2xl text-white group-hover:underline underline-offset-4">
                  {area.name}
                </span>
                <ArrowRight className="w-5 h-5 text-[#9AF4EE] shrink-0 transition-transform duration-200 group-hover:translate-x-1.5" />
              </Link>
            ))}
          </div>

          <div className="mt-10">
            <CrescentButton href="/practice-areas" variant="mint">
              Explore all practice areas
            </CrescentButton>
          </div>
        </div>
      </section>

      {/* 4B. SECTORS SPLIT SECTION (matching Sectors reference screenshot) */}
      <section className="relative bg-white border-b border-[#E5EEF4] overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-2">
          <div className="relative px-6 sm:px-12 xl:px-20 py-16 sm:py-24 flex flex-col justify-center">
            <EditorialEyebrow label="Sectors" />
            <h2 className="mt-5 font-serif text-3xl sm:text-4xl lg:text-5xl leading-[1.12] text-[#001C48] font-medium">
              Solving complex problems for industry leaders and disruptors
            </h2>
            <p className="mt-5 text-base leading-relaxed text-[#4B5B73] max-w-lg">
              We advise enterprise operators, infrastructure sponsors, financial institutions,
              and high-growth ventures across core economic sectors.
            </p>
            <div className="mt-8">
              <CrescentButton href="/practice-areas" variant="mint">
                Our sector expertise
              </CrescentButton>
            </div>
            <AngledGradientAccent />
          </div>

          <div className="relative min-h-[320px] lg:min-h-[460px] bg-[#001C48]">
            {sectorsImage ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={sectorsImage.url}
                alt={sectorsImage.altText}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full min-h-[320px] bg-gradient-to-br from-[#001C48] via-[#00337A] to-[#00509E] flex flex-col justify-between p-10 sm:p-14 text-white">
                <span className="text-xs tracking-[0.24em] uppercase text-[#9AF4EE]">
                  Sector Focus
                </span>
                <p className="font-serif text-2xl sm:text-3xl leading-snug max-w-md">
                  Energy, Infrastructure, Financial Services, Real Estate, and Technology.
                </p>
                <span className="text-xs uppercase tracking-[0.2em] text-white/60">
                  Crescent &amp; Co.
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5. WHY CLIENTS WORK WITH CRESCENT & CO. */}
      {settings.whyChoose.length > 0 && (
        <section className="bg-white py-16 sm:py-20 border-b border-[#E5EEF4]">
          <div className="max-w-7xl mx-auto px-6 xl:px-8">
            <div className="max-w-2xl">
              <EditorialEyebrow label="Why Crescent & Co." />
              <h2 className="mt-4 font-serif text-3xl sm:text-4xl text-[#001C48] font-medium">
                Trusted judgment for consequential decisions
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {settings.whyChoose.map((item, idx) => {
                const Icon = whyIcons[idx % whyIcons.length];
                return (
                  <div
                    key={item.title}
                    className="p-6 bg-[#F7FAFC] border border-[#E2EDF4] hover:border-[#00C2D1] transition-colors"
                  >
                    <div className="w-10 h-10 bg-[#001C48] text-[#9AF4EE] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="mt-5 font-serif text-xl text-[#001C48] font-medium">
                      {item.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#4B5B73]">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 6. OUR PEOPLE SECTION */}
      <section className="bg-[#00337A] text-white py-16 sm:py-20 overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <EditorialEyebrow label="Our People" tone="light" />
            <h2 className="mt-5 font-serif text-3xl sm:text-4xl lg:text-5xl leading-tight font-medium">
              Dedicated counsel across diverse areas of law
            </h2>
            <p className="mt-5 text-base leading-relaxed text-white/80 max-w-lg">
              {lawyers.length > 0
                ? `Explore our directory of ${lawyers.length} legal ${
                    lawyers.length === 1 ? "practitioner" : "practitioners"
                  } advising clients across corporate, commercial, property, technology, and contentious mandates.`
                : "Our legal directory is dynamically managed through our firm portal. Connect with our team or view published practitioner profiles."}
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <CrescentButton href="/people" variant="mint">
                Meet the team
              </CrescentButton>
            </div>

            {lawyers.length > 0 && (
              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg">
                {lawyers.slice(0, 2).map((lawyer) => (
                  <Link
                    key={lawyer.id}
                    href={`/people/${lawyer.slug}`}
                    className="p-3.5 bg-[#002359]/80 border border-white/15 hover:border-[#9AF4EE] transition-colors"
                  >
                    <p className="font-serif text-base text-white">{lawyer.fullName}</p>
                    <p className="text-xs text-[#9AF4EE] mt-0.5">{lawyer.designation}</p>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <DiamondPortraitFrame
              imageUrl={peopleBannerImg?.url || featuredLawyer?.photo?.url || null}
              alt={
                peopleBannerImg?.altText ||
                featuredLawyer?.fullName ||
                "Crescent & Co. Legal Team"
              }
              fallbackTitle={featuredLawyer?.fullName || "Crescent & Co."}
              fallbackSubtitle={featuredLawyer?.designation || "Our Legal Team"}
            />
          </div>
        </div>
      </section>

      {/* 7. FIND A LAWYER SEARCH PANEL */}
      <LawyerSearchBand
        practiceAreas={practiceAreas.map((p) => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
        }))}
        designations={designations}
      />

      {/* 8. KNOWLEDGE CENTRE */}
      <section className="bg-white py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-6 xl:px-8">
          <h2 className="font-serif text-3xl sm:text-4xl text-[#001C48] font-medium">
            Knowledge Centre
          </h2>

          {knowledgeArticles.length > 0 && (
            <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-8">
              {knowledgeArticles.map((art) => (
                <Link
                  key={art.id}
                  href={`/insights/${art.slug}`}
                  className="group flex flex-col"
                >
                  <EditorialMedia
                    src={art.featuredImage?.url}
                    alt={art.featuredImage?.altText || art.title}
                    label={art.category.name}
                    aspectClass="aspect-[16/10]"
                  />
                  <p className="mt-4 text-[11px] tracking-[0.16em] uppercase text-[#738296] font-medium">
                    {formatEditorialDate(art.publishedAt || art.createdAt)}
                  </p>
                  <h3 className="mt-2 text-lg font-semibold leading-snug text-[#001C48] group-hover:text-[#00337A] transition-colors">
                    {art.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#4B5B73] line-clamp-3">
                    {art.excerpt}
                  </p>
                </Link>
              ))}
            </div>
          )}

          <div className="mt-10">
            <CrescentButton href="/insights" variant="mint">
              Go to Knowledge Centre
            </CrescentButton>
          </div>
        </div>
      </section>

      {/* 9. INSIGHTS VIDEOS CAROUSEL */}
      <InsightsCarousel items={carouselItems} />

      {/* 10. CAREERS / CULTURE SPLIT SECTION */}
      <section className="relative bg-white border-t border-[#E5EEF4] overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-2">
          <div className="relative px-6 sm:px-12 xl:px-20 py-16 sm:py-24 flex flex-col justify-center">
            <EditorialEyebrow label={settings.careersEyebrow} />
            <h2 className="mt-5 font-serif text-3xl sm:text-4xl lg:text-5xl text-[#001C48] font-medium">
              {settings.careersHeadline}
            </h2>
            <p className="mt-5 text-base leading-relaxed text-[#4B5B73] max-w-lg">
              {settings.careersSummary}
            </p>
            <div className="mt-8">
              <CrescentButton href="/about#values" variant="mint">
                Find out more
              </CrescentButton>
            </div>
            <AngledGradientAccent />
          </div>

          <div className="relative min-h-[300px] lg:min-h-[420px] bg-[#001C48]">
            {careersImg ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={careersImg.url}
                alt={careersImg.altText}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full min-h-[300px] bg-gradient-to-tr from-[#001C48] via-[#00337A] to-[#00559B] flex flex-col justify-center p-10 sm:p-14 text-white">
                <span className="text-xs tracking-[0.24em] uppercase text-[#9AF4EE]">
                  Firm Ethos
                </span>
                <p className="mt-3 font-serif text-2xl sm:text-3xl leading-snug max-w-md">
                  Intellectual rigour, collaborative mentorship, and enduring client trust.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 11. OFFICES / CONSULTATION CTA SECTION */}
      <section className="bg-[#00337A] text-white py-16 sm:py-20 overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <EditorialEyebrow label="Offices" tone="light" />
            <h2 className="mt-5 font-serif text-3xl sm:text-4xl lg:text-5xl font-medium">
              {settings.officesCtaHeadline}
            </h2>
            <p className="mt-4 text-base text-white/80 max-w-md">
              {settings.officesCtaSummary}
            </p>
            <div className="mt-8">
              <CrescentButton href="/contact" variant="mint">
                Get in touch
              </CrescentButton>
            </div>
          </div>

          <div className="lg:col-span-6">
            <DiamondPortraitFrame
              imageUrl={officesBannerImg?.url ?? null}
              alt={officesBannerImg?.altText || "Crescent & Co. Offices"}
              fallbackTitle="Schedule a Consultation"
              fallbackSubtitle={settings.locationsLabel}
            />
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
