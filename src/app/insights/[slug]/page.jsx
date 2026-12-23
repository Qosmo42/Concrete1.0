import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock, Calendar, User } from "lucide-react";
import { PublicShell } from "@/components/layout/PublicShell";
import { CrescentButton } from "@/components/ui/GeometricMotifs";
import { EditorialMedia } from "@/components/ui/EditorialMedia";
import { prisma } from "@/lib/prisma";
import { sanitizeRichText } from "@/lib/sanitize";
import { formatEditorialDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const article = await prisma.article.findFirst({
    where: { slug, isPublished: true },
    select: {
      title: true,
      excerpt: true,
      seoTitle: true,
      seoDescription: true,
      featuredImage: { select: { url: true } },
    },
  });

  if (!article) return { title: "Publication Not Found" };

  return {
    title: article.seoTitle || article.title,
    description: article.seoDescription || article.excerpt,
    openGraph: {
      title: article.seoTitle || article.title,
      description: article.seoDescription || article.excerpt,
      type: "article",
      ...(article.featuredImage?.url ? { images: [article.featuredImage.url] } : {}),
    },
  };
}

export default async function ArticleDetailPage({ params }) {
  const { slug } = await params;

  const article = await prisma.article.findFirst({
    where: { slug, isPublished: true },
    include: {
      category: true,
      featuredImage: true,
      practiceArea: { select: { id: true, name: true, slug: true } },
      author: {
        select: {
          id: true,
          fullName: true,
          slug: true,
          designation: true,
          isPublished: true,
          photo: true,
        },
      },
    },
  });

  if (!article) notFound();

  const related = await prisma.article.findMany({
    where: {
      isPublished: true,
      id: { not: article.id },
      OR: [
        { categoryId: article.categoryId },
        ...(article.practiceAreaId ? [{ practiceAreaId: article.practiceAreaId }] : []),
      ],
    },
    orderBy: { publishedAt: "desc" },
    take: 3,
    include: {
      category: true,
      featuredImage: true,
    },
  });

  const safeHtml = sanitizeRichText(article.content);

  function getVideoPlayer(rawUrl) {
    if (!rawUrl) return null;
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;

    // YouTube watch or short URL
    const ytMatch = trimmed.match(
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/
    );
    if (ytMatch?.[1]) {
      return (
        <div className="aspect-video w-full bg-black border border-[#D7E5EE] shadow-xl overflow-hidden">
          <iframe
            title={article.title}
            src={`https://www.youtube-nocookie.com/embed/${ytMatch[1]}`}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      );
    }

    // Vimeo URL
    const vimeoMatch = trimmed.match(/vimeo\.com\/(\d+)/);
    if (vimeoMatch?.[1]) {
      return (
        <div className="aspect-video w-full bg-black border border-[#D7E5EE] shadow-xl overflow-hidden">
          <iframe
            title={article.title}
            src={`https://player.vimeo.com/video/${vimeoMatch[1]}`}
            className="w-full h-full border-0"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
          />
        </div>
      );
    }

    // Direct uploaded MP4 / WebM or Cloudinary video URL
    return (
      <div className="w-full bg-black border border-[#D7E5EE] shadow-xl overflow-hidden">
        <video
          controls
          playsInline
          preload="metadata"
          poster={article.featuredImage?.url || undefined}
          className="w-full aspect-video"
        >
          <source src={trimmed} />
          Your browser does not support embedded video playback.
        </video>
      </div>
    );
  }

  const videoPlayer = getVideoPlayer(article.videoUrl);

  return (
    <PublicShell>
      {/* Editorial Article Header */}
      <article>
        <header className="bg-[#001C48] text-white py-14 sm:py-20">
          <div className="max-w-4xl mx-auto px-6 xl:px-8">
            <Link
              href="/insights"
              className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#9AF4EE] hover:text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Insights</span>
            </Link>

            <div className="mt-6 flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.16em]">
              <Link
                href={`/insights?category=${article.category.slug}`}
                className="px-3 py-1 bg-[#00337A] text-[#9AF4EE] font-semibold"
              >
                {article.category.name}
              </Link>
              {article.practiceArea && (
                <Link
                  href={`/practice-areas/${article.practiceArea.slug}`}
                  className="px-3 py-1 border border-white/25 text-white/90 hover:border-[#9AF4EE]"
                >
                  {article.practiceArea.name}
                </Link>
              )}
            </div>

            <h1 className="mt-5 font-serif text-3xl sm:text-5xl leading-[1.15] font-normal">
              {article.title}
            </h1>

            <p className="mt-5 text-base sm:text-lg text-white/80 leading-relaxed">
              {article.excerpt}
            </p>

            <div className="mt-8 pt-6 border-t border-white/15 flex flex-wrap items-center gap-6 text-xs sm:text-sm text-white/80">
              <span className="inline-flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#18D2D8]" />
                {formatEditorialDate(article.publishedAt || article.createdAt)}
              </span>
              <span className="inline-flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#18D2D8]" />
                {article.readingTimeMinutes} min read
              </span>
              {article.author && article.author.isPublished && (
                <Link
                  href={`/people/${article.author.slug}`}
                  className="inline-flex items-center gap-2 text-[#9AF4EE] hover:underline"
                >
                  <User className="w-4 h-4" />
                  <span>
                    {article.author.fullName}, {article.author.designation}
                  </span>
                </Link>
              )}
            </div>
          </div>
        </header>

        {/* Video Player or Featured Image */}
        {videoPlayer ? (
          <div className="max-w-4xl mx-auto px-6 xl:px-8 -mt-6 sm:-mt-8 relative z-10">
            {videoPlayer}
          </div>
        ) : (
          article.featuredImage && (
            <div className="max-w-4xl mx-auto px-6 xl:px-8 -mt-6 sm:-mt-8 relative z-10">
              <div className="overflow-hidden shadow-xl border border-[#D7E5EE] bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={article.featuredImage.url}
                  alt={article.featuredImage.altText || article.title}
                  className="w-full max-h-[480px] object-cover"
                />
              </div>
            </div>
          )
        )}

        {/* Rich Text Article Body */}
        <div className="max-w-4xl mx-auto px-6 xl:px-8 py-12 sm:py-16">
          <div
            className="crescent-prose"
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />

          <div className="mt-12 p-8 bg-[#F7FAFC] border border-[#D7E5EE] flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <p className="font-serif text-xl text-[#001C48]">
                Questions about this briefing?
              </p>
              <p className="mt-1 text-sm text-[#4B5B73]">
                Contact Crescent &amp; Co. for tailored advice specific to your matter.
              </p>
            </div>
            <CrescentButton href="/contact" variant="mint" className="shrink-0">
              Speak with Us
            </CrescentButton>
          </div>
        </div>
      </article>

      {/* Related Articles */}
      {related.length > 0 && (
        <section className="bg-[#F7FAFC] border-t border-[#E5EEF4] py-16">
          <div className="max-w-7xl mx-auto px-6 xl:px-8">
            <h2 className="font-serif text-3xl text-[#001C48] font-medium">
              Related Publications
            </h2>
            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-8">
              {related.map((item) => (
                <Link
                  key={item.id}
                  href={`/insights/${item.slug}`}
                  className="group bg-white border border-[#D7E5EE] hover:border-[#00C2D1] transition-colors flex flex-col"
                >
                  <EditorialMedia
                    src={item.featuredImage?.url}
                    alt={item.featuredImage?.altText || item.title}
                    label={item.category.name}
                    aspectClass="aspect-[16/10]"
                  />
                  <div className="p-6">
                    <p className="text-[11px] uppercase tracking-wider text-[#738296]">
                      {formatEditorialDate(item.publishedAt || item.createdAt)}
                    </p>
                    <h3 className="mt-2 font-serif text-xl text-[#001C48] group-hover:text-[#00337A]">
                      {item.title}
                    </h3>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </PublicShell>
  );
}
