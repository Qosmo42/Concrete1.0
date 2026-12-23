import React from "react";
import Link from "next/link";
import { Search, Clock, ArrowRight } from "lucide-react";
import { PublicShell } from "@/components/layout/PublicShell";
import {
  EditorialEyebrow,
  IsometricCubePattern,
} from "@/components/ui/GeometricMotifs";
import { EditorialMedia } from "@/components/ui/EditorialMedia";
import { getArticleCategories, getPublishedArticles } from "@/lib/queries";
import { formatEditorialDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Insights, Articles & News",
  description:
    "Legal articles, regulatory updates, case commentary, and firm announcements from Crescent & Co.",
};

const PAGE_SIZE = 6;

export default async function InsightsPage({ searchParams }) {
  const params = await searchParams;
  const activeCategory = params.category || "";
  const activeType = params.type || "";
  const query = params.q || "";
  const currentPage = Math.max(1, Number(params.page || "1") || 1);
  const skip = (currentPage - 1) * PAGE_SIZE;

  const [categories, { items: articles, total }] = await Promise.all([
    getArticleCategories(),
    getPublishedArticles({
      categorySlug: activeCategory || undefined,
      articleType: activeType || undefined,
      query: query || undefined,
      take: PAGE_SIZE,
      skip,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function buildUrl(overrides) {
    const sp = new URLSearchParams();
    const nextCat = overrides.category !== undefined ? overrides.category : activeCategory;
    const nextType = overrides.type !== undefined ? overrides.type : activeType;
    const nextQ = overrides.q !== undefined ? overrides.q : query;
    const nextPage = overrides.page !== undefined ? overrides.page : 1;
    if (nextCat) sp.set("category", nextCat);
    if (nextType) sp.set("type", nextType);
    if (nextQ) sp.set("q", nextQ);
    if (nextPage > 1) sp.set("page", String(nextPage));
    const str = sp.toString();
    return str ? `/insights?${str}` : "/insights";
  }

  return (
    <PublicShell>
      {/* Hero */}
      <section className="bg-[#001C48] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 pt-16 pb-12 sm:pt-24 sm:pb-16">
          <EditorialEyebrow label="Knowledge Centre" tone="light" />
          <h1 className="mt-5 font-serif text-4xl sm:text-5xl lg:text-6xl font-normal max-w-3xl">
            Insights, Publications &amp; Firm News
          </h1>
          <p className="mt-5 max-w-2xl text-base text-white/80">
            Analysis on corporate structuring, regulatory developments, property transactions,
            technology governance, and commercial disputes.
          </p>
        </div>
        <IsometricCubePattern variant="hero" />
      </section>

      {/* Filter & Search Bar */}
      <section className="bg-[#F7FAFC] border-b border-[#D7E5EE] py-8">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={buildUrl({ category: "", type: "", page: 1 })}
              className={`px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                !activeCategory && !activeType
                  ? "bg-[#001C48] text-white"
                  : "bg-white text-[#001C48] border border-[#D7E5EE] hover:border-[#00C2D1]"
              }`}
            >
              All Publications
            </Link>
            {categories.map((cat) => (
              <Link
                key={cat.id}
                href={buildUrl({ category: cat.slug, type: "", page: 1 })}
                className={`px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                  activeCategory === cat.slug
                    ? "bg-[#001C48] text-white"
                    : "bg-white text-[#001C48] border border-[#D7E5EE] hover:border-[#00C2D1]"
                }`}
              >
                {cat.name}
              </Link>
            ))}
            <Link
              href={buildUrl({ category: "", type: "VIDEO_INSIGHT", page: 1 })}
              className={`px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                activeType === "VIDEO_INSIGHT"
                  ? "bg-[#001C48] text-[#9AF4EE]"
                  : "bg-white text-[#001C48] border border-[#D7E5EE] hover:border-[#00C2D1]"
              }`}
            >
              Insight Videos
            </Link>
          </div>

          <form action="/insights" method="get" className="flex w-full lg:w-80">
            {activeCategory && (
              <input type="hidden" name="category" value={activeCategory} />
            )}
            <div className="relative flex-1">
              <input
                type="search"
                name="q"
                defaultValue={query}
                placeholder="Search insights..."
                aria-label="Search insights"
                className="w-full h-11 pl-4 pr-11 bg-white border border-[#D7E5EE] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
              />
              <button
                type="submit"
                aria-label="Run search"
                className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-[#001C48] hover:text-[#00C2D1] cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Articles Grid */}
      <section className="bg-white py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-6 xl:px-8">
          {articles.length === 0 ? (
            <div className="border border-[#D7E5EE] bg-[#F7FAFC] p-12 text-center max-w-xl mx-auto">
              <p className="font-serif text-2xl text-[#001C48]">
                No publications found
              </p>
              <p className="mt-2 text-sm text-[#4B5B73]">
                Try clearing your search or selecting a different publication category.
              </p>
              <Link
                href="/insights"
                className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold"
              >
                View All Publications
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
              {articles.map((article) => (
                <article key={article.id} className="group flex flex-col border-b border-[#EDF3F7] pb-8">
                  <Link href={`/insights/${article.slug}`} className="block">
                    <EditorialMedia
                      src={article.featuredImage?.url}
                      alt={article.featuredImage?.altText || article.title}
                      label={article.category.name}
                      aspectClass="aspect-[16/10]"
                    />
                  </Link>

                  <div className="mt-4 flex items-center justify-between text-[11px] tracking-[0.15em] uppercase text-[#738296] font-medium">
                    <span>{formatEditorialDate(article.publishedAt || article.createdAt)}</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#00C2D1]" />
                      {article.readingTimeMinutes} min read
                    </span>
                  </div>

                  <Link href={`/insights/${article.slug}`} className="mt-2.5 block">
                    <h2 className="font-serif text-xl sm:text-2xl leading-snug text-[#001C48] group-hover:text-[#00337A] transition-colors">
                      {article.title}
                    </h2>
                  </Link>

                  <p className="mt-3 text-sm leading-relaxed text-[#4B5B73] line-clamp-3 flex-1">
                    {article.excerpt}
                  </p>

                  <div className="mt-5 flex items-center justify-between text-xs font-semibold text-[#001C48]">
                    <span className="text-[#00337A]">{article.category.name}</span>
                    <Link
                      href={`/insights/${article.slug}`}
                      className="inline-flex items-center gap-1.5 hover:text-[#00C2D1]"
                    >
                      <span>Read Article</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <nav
              aria-label="Publications pagination"
              className="mt-14 pt-8 border-t border-[#E5EEF4] flex items-center justify-between"
            >
              <Link
                href={buildUrl({ page: Math.max(1, currentPage - 1) })}
                aria-disabled={currentPage <= 1}
                className={`px-5 py-2.5 text-sm font-semibold border border-[#D7E5EE] ${
                  currentPage <= 1
                    ? "pointer-events-none opacity-40 text-[#738296]"
                    : "text-[#001C48] hover:border-[#00C2D1]"
                }`}
              >
                Previous
              </Link>

              <span className="text-sm text-[#4B5B73]">
                Page <strong className="text-[#001C48]">{currentPage}</strong> of{" "}
                <strong className="text-[#001C48]">{totalPages}</strong>
              </span>

              <Link
                href={buildUrl({ page: Math.min(totalPages, currentPage + 1) })}
                aria-disabled={currentPage >= totalPages}
                className={`px-5 py-2.5 text-sm font-semibold border border-[#D7E5EE] ${
                  currentPage >= totalPages
                    ? "pointer-events-none opacity-40 text-[#738296]"
                    : "text-[#001C48] hover:border-[#00C2D1]"
                }`}
              >
                Next
              </Link>
            </nav>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
