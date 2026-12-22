import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PostCard } from '../components/PostCard';
import { PublicLayout } from '../components/PublicLayout';
import { SeoHead } from '../components/SeoHead';
import { Sidebar } from '../components/Sidebar';
import { useSiteData } from '../context/SiteDataContext';

const PER_PAGE = 6;

export const CategoryPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { posts, categories } = useSiteData();
  const [sortBy, setSortBy] = useState<'newest' | 'popular'>('newest');
  const [page, setPage] = useState(1);

  const category = categories.find((c) => c.slug === slug);

  const filteredPosts = useMemo(() => {
    const list = posts.filter((p) => p.categorySlug === slug);
    const sorted = [...list];
    if (sortBy === 'popular') {
      sorted.sort((a, b) => (b.views || 0) - (a.views || 0));
    } else {
      sorted.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
    }
    return sorted;
  }, [posts, slug, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredPosts.length / PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pagePosts = filteredPosts.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  const heading = category ? category.name : (slug || 'Category').replace(/-/g, ' ');
  const description =
    category?.description ||
    'Browse practical guides, copyable prompts, and creator resources published on Prem Editor.';

  return (
    <PublicLayout>
      <SeoHead title={`${heading} – Prem Editor`} description={description} />

      <section className="border-b border-[#E4E5E9] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <nav aria-label="Breadcrumb" className="text-xs text-[#6B7280] flex items-center gap-2">
            <Link to="/" className="hover:text-[#111318]">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[#111318] font-medium">{heading}</span>
          </nav>

          <div className="mt-4 flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318]">
                {heading}
              </h1>
              <p className="mt-3 text-sm sm:text-base text-[#555B66] leading-relaxed">
                {description}
              </p>
            </div>

            {/* Sort Controls */}
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs text-[#6B7280] tabular-nums">
                {filteredPosts.length} {filteredPosts.length === 1 ? 'post' : 'posts'}
              </span>
              <div
                className="inline-flex p-1 bg-[#F2F3F5] rounded-md border border-[#E4E5E9]"
                role="group"
                aria-label="Sort posts"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSortBy('newest');
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    sortBy === 'newest'
                      ? 'bg-white text-[#111318] shadow-xs'
                      : 'text-[#555B66] hover:text-[#111318]'
                  }`}
                >
                  Newest
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSortBy('popular');
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    sortBy === 'popular'
                      ? 'bg-white text-[#111318] shadow-xs'
                      : 'text-[#555B66] hover:text-[#111318]'
                  }`}
                >
                  Popular
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
          <div className="lg:col-span-8">
            {pagePosts.length === 0 ? (
              <div className="bg-white border border-[#E4E5E9] rounded-lg p-12 text-center">
                <h2 className="font-display text-xl font-bold text-[#111318]">
                  No articles published here yet
                </h2>
                <p className="mt-2 text-sm text-[#555B66]">
                  Explore other categories or return to the homepage.
                </p>
                <Link
                  to="/"
                  className="mt-6 inline-flex px-4 py-2 text-sm font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors"
                >
                  Back to Home
                </Link>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {pagePosts.map((post) => (
                    <PostCard key={post.id} post={post} />
                  ))}
                </div>

                {totalPages > 1 && (
                  <nav
                    aria-label="Pagination"
                    className="mt-10 pt-6 border-t border-[#E4E5E9] flex items-center justify-between"
                  >
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E4E5E9] bg-white rounded-md text-[#111318] disabled:opacity-40 hover:bg-[#F2F3F5] cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      Previous
                    </button>
                    <span className="text-xs text-[#555B66] tabular-nums">
                      Page {safePage} of {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E4E5E9] bg-white rounded-md text-[#111318] disabled:opacity-40 hover:bg-[#F2F3F5] cursor-pointer disabled:cursor-not-allowed"
                    >
                      Next
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </nav>
                )}
              </>
            )}
          </div>

          <div className="lg:col-span-4">
            <Sidebar />
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
