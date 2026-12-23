import React from "react";
import Link from "next/link";
import { Search, ArrowRight } from "lucide-react";
import { PublicShell } from "@/components/layout/PublicShell";
import { EditorialEyebrow, IsometricCubePattern } from "@/components/ui/GeometricMotifs";
import { prisma } from "@/lib/prisma";
import { formatEditorialDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Search",
  description: "Search practice areas, legal insights, and team profiles at Crescent & Co.",
};

export default async function SearchPage({ searchParams }) {
  const { q } = await searchParams;
  const query = (q || "").trim();

  const [articles, lawyers, practiceAreas] = query
    ? await Promise.all([
        prisma.article.findMany({
          where: {
            isPublished: true,
            OR: [
              { title: { contains: query } },
              { excerpt: { contains: query } },
              { content: { contains: query } },
            ],
          },
          orderBy: { publishedAt: "desc" },
          take: 12,
          include: { category: true },
        }),
        prisma.lawyer.findMany({
          where: {
            isPublished: true,
            OR: [
              { fullName: { contains: query } },
              { designation: { contains: query } },
              { bio: { contains: query } },
            ],
          },
          orderBy: { fullName: "asc" },
          take: 12,
        }),
        prisma.practiceArea.findMany({
          where: {
            isPublished: true,
            OR: [
              { name: { contains: query } },
              { summary: { contains: query } },
              { overview: { contains: query } },
            ],
          },
          orderBy: { displayOrder: "asc" },
          take: 12,
        }),
      ])
    : [[], [], []];

  const totalResults = articles.length + lawyers.length + practiceAreas.length;

  return (
    <PublicShell>
      <section className="bg-[#001C48] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 pt-16 pb-12 sm:pt-20 sm:pb-14">
          <EditorialEyebrow label="Search" tone="light" />
          <h1 className="mt-4 font-serif text-4xl sm:text-5xl font-normal">
            Search Crescent &amp; Co.
          </h1>
          <form action="/search" method="get" className="mt-8 max-w-2xl flex">
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Search practice areas, publications, or lawyers..."
              aria-label="Search query"
              className="flex-1 h-12 px-5 bg-white text-[#001C48] text-sm focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
            />
            <button
              type="submit"
              className="px-6 h-12 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#7CEBE4] cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>Search</span>
            </button>
          </form>
        </div>
        <IsometricCubePattern variant="hero" />
      </section>

      <section className="bg-white py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 space-y-12">
          {!query ? (
            <p className="text-base text-[#4B5B73]">
              Enter a keyword above to search across practice areas, our legal team, and
              published articles.
            </p>
          ) : totalResults === 0 ? (
            <div className="p-10 border border-[#D7E5EE] bg-[#F7FAFC]">
              <h2 className="font-serif text-2xl text-[#001C48]">
                No results found for &ldquo;{query}&rdquo;
              </h2>
              <p className="mt-2 text-sm text-[#4B5B73]">
                Try a broader term or explore our Practice Areas and Knowledge Centre.
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm text-[#4B5B73]">
                Showing <strong className="text-[#001C48]">{totalResults}</strong>{" "}
                {totalResults === 1 ? "result" : "results"} for &ldquo;
                <strong className="text-[#001C48]">{query}</strong>&rdquo;.
              </p>

              {practiceAreas.length > 0 && (
                <div>
                  <h2 className="font-serif text-2xl text-[#001C48] pb-3 border-b border-[#E5EEF4]">
                    Practice Areas ({practiceAreas.length})
                  </h2>
                  <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                    {practiceAreas.map((pa) => (
                      <Link
                        key={pa.id}
                        href={`/practice-areas/${pa.slug}`}
                        className="p-5 border border-[#D7E5EE] hover:border-[#00C2D1] flex items-center justify-between gap-4"
                      >
                        <div>
                          <p className="font-serif text-xl text-[#001C48]">{pa.name}</p>
                          <p className="mt-1 text-sm text-[#4B5B73] line-clamp-2">{pa.summary}</p>
                        </div>
                        <ArrowRight className="w-4 h-4 text-[#00C2D1] shrink-0" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {lawyers.length > 0 && (
                <div>
                  <h2 className="font-serif text-2xl text-[#001C48] pb-3 border-b border-[#E5EEF4]">
                    Our People ({lawyers.length})
                  </h2>
                  <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                    {lawyers.map((l) => (
                      <Link
                        key={l.id}
                        href={`/people/${l.slug}`}
                        className="p-5 border border-[#D7E5EE] hover:border-[#00C2D1]"
                      >
                        <p className="text-xs uppercase tracking-wider text-[#00C2D1] font-semibold">
                          {l.designation}
                        </p>
                        <p className="mt-1 font-serif text-xl text-[#001C48]">{l.fullName}</p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {articles.length > 0 && (
                <div>
                  <h2 className="font-serif text-2xl text-[#001C48] pb-3 border-b border-[#E5EEF4]">
                    Publications &amp; News ({articles.length})
                  </h2>
                  <div className="mt-4 divide-y divide-[#E5EEF4]">
                    {articles.map((art) => (
                      <Link
                        key={art.id}
                        href={`/insights/${art.slug}`}
                        className="py-4 block group"
                      >
                        <p className="text-[11px] uppercase tracking-wider text-[#738296]">
                          {art.category.name} &bull;{" "}
                          {formatEditorialDate(art.publishedAt || art.createdAt)}
                        </p>
                        <p className="mt-1 font-serif text-xl text-[#001C48] group-hover:text-[#00337A]">
                          {art.title}
                        </p>
                        <p className="mt-1 text-sm text-[#4B5B73] line-clamp-2">
                          {art.excerpt}
                        </p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
