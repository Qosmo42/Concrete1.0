import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { PostCard } from '../components/PostCard';
import { PostThumbnail } from '../components/PostThumbnail';
import { PublicLayout } from '../components/PublicLayout';
import { SeoHead } from '../components/SeoHead';
import { Sidebar } from '../components/Sidebar';
import { useSiteData } from '../context/SiteDataContext';
import { formatDisplayDate } from '../utils/sanitize';

const PAGE_SIZE = 6;

export const HomePage: React.FC = () => {
  const { posts, categories, settings, loading } = useSiteData();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const navigate = useNavigate();

  const featuredPosts = useMemo(() => {
    const flagged = posts.filter((p) => p.isFeatured);
    return flagged.length > 0 ? flagged.slice(0, 3) : posts.slice(0, 3);
  }, [posts]);

  const leadPost = featuredPosts[0];
  const secondaryFeatured = featuredPosts.slice(1, 3);

  const recentPool = useMemo(() => {
    const base = posts.filter((p) => p.showInRecent || !featuredPosts.some((f) => f.id === p.id));
    if (selectedCategory === 'all') return base;
    return posts.filter((p) => p.categorySlug === selectedCategory);
  }, [posts, featuredPosts, selectedCategory]);

  const visiblePosts = recentPool.slice(0, visibleCount);
  const hasMore = visibleCount < recentPool.length;

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    navigate(`/search?q=${encodeURIComponent(q)}`);
  };

  const jsonLd = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: settings.siteName,
      url: typeof window !== 'undefined' ? window.location.origin : '',
      description: settings.description,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${typeof window !== 'undefined' ? window.location.origin : ''}/search?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    }),
    [settings.siteName, settings.description]
  );

  return (
    <PublicLayout>
      <SeoHead
        title={`${settings.siteName} – AI Prompts, Templates & Tech Guides`}
        description={settings.description}
        jsonLd={jsonLd}
      />

      {/* Editorial Hero & Quick Search */}
      <section className="border-b border-[#E4E5E9] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
          <div className="max-w-3xl">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-[-0.025em] text-[#111318] leading-[1.12]">
              {settings.heroHeading}
            </h1>
            <p className="mt-4 text-base sm:text-[1.05rem] text-[#555B66] leading-relaxed max-w-2xl">
              {settings.heroSubheading}
            </p>
            <form
              onSubmit={handleHeroSearch}
              className="mt-6 flex flex-col sm:flex-row gap-2.5 max-w-xl"
            >
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search prompts, templates, apps, or tips..."
                  aria-label="Search Prem Editor"
                  className="w-full pl-10 pr-4 py-2.5 text-sm border border-[#D4D7DE] rounded-md bg-[#FAFAFA] text-[#111318] placeholder:text-[#737A87] focus:outline-none focus:border-[#1D4ED8] focus:bg-white transition-colors"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 text-sm font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Search Articles
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Featured Stories (3-tier editorial salience) */}
      {leadPost && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-12">
          <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-[#E4E5E9]">
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#111318]">
              Featured Guides
            </h2>
            <Link
              to="/category/ai-video-prompts"
              className="text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF] whitespace-nowrap shrink-0"
            >
              Browse AI Video
            </Link>
          </div>

          <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Lead Story */}
            <article className="lg:col-span-7 group bg-white border border-[#E4E5E9] rounded-lg overflow-hidden flex flex-col hover:border-[#C5CAD3] transition-colors">
              <Link to={`/post/${leadPost.slug}`} className="block overflow-hidden" tabIndex={-1}>
                <PostThumbnail
                  src={leadPost.featuredImage}
                  alt={leadPost.title}
                  categorySlug={leadPost.categorySlug}
                  title={leadPost.title}
                  className="aspect-[16/9]"
                  priority
                />
              </Link>
              <div className="p-6 sm:p-7 flex flex-col flex-1">
                <div className="flex items-center gap-2 text-xs text-[#555B66]">
                  <Link
                    to={`/category/${leadPost.categorySlug}`}
                    className="font-semibold text-[#1D4ED8] hover:text-[#1E40AF]"
                  >
                    {leadPost.categoryName}
                  </Link>
                  <span aria-hidden="true">·</span>
                  <time dateTime={leadPost.publishedAt} className="tabular-nums">
                    {formatDisplayDate(leadPost.publishedAt)}
                  </time>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{leadPost.readTimeMinutes} min read</span>
                </div>
                <h3 className="mt-3 font-display text-2xl sm:text-[1.85rem] font-bold tracking-tight text-[#111318] leading-tight">
                  <Link
                    to={`/post/${leadPost.slug}`}
                    className="hover:text-[#1D4ED8] transition-colors"
                  >
                    {leadPost.title}
                  </Link>
                </h3>
                <p className="mt-3 text-sm sm:text-[15px] text-[#555B66] leading-relaxed flex-1">
                  {leadPost.excerpt}
                </p>
                <div className="mt-6 pt-4 border-t border-[#ECEEF2] flex items-center justify-between gap-4">
                  <span className="text-xs text-[#6B7280]">By {leadPost.authorName}</span>
                  <Link
                    to={`/post/${leadPost.slug}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111318] group-hover:text-[#1D4ED8] transition-colors"
                  >
                    Read More
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </div>
            </article>

            {/* Secondary Featured Stack */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              {secondaryFeatured.map((post) => (
                <article
                  key={post.id}
                  className="group flex-1 bg-white border border-[#E4E5E9] rounded-lg overflow-hidden grid grid-cols-1 sm:grid-cols-12 items-stretch hover:border-[#C5CAD3] transition-colors"
                >
                  <Link
                    to={`/post/${post.slug}`}
                    className="sm:col-span-5 block overflow-hidden"
                    tabIndex={-1}
                  >
                    <PostThumbnail
                      src={post.featuredImage}
                      alt={post.title}
                      categorySlug={post.categorySlug}
                      title={post.title}
                      className="aspect-[4/3] sm:aspect-auto sm:h-full"
                    />
                  </Link>
                  <div className="sm:col-span-7 p-5 flex flex-col">
                    <div className="flex items-center gap-2 text-xs text-[#555B66]">
                      <Link
                        to={`/category/${post.categorySlug}`}
                        className="font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                      >
                        {post.categoryName}
                      </Link>
                      <span aria-hidden="true">·</span>
                      <time dateTime={post.publishedAt} className="tabular-nums">
                        {formatDisplayDate(post.publishedAt)}
                      </time>
                    </div>
                    <h3 className="mt-2 font-display text-lg font-bold tracking-tight text-[#111318] leading-snug">
                      <Link
                        to={`/post/${post.slug}`}
                        className="hover:text-[#1D4ED8] transition-colors"
                      >
                        {post.title}
                      </Link>
                    </h3>
                    <p className="mt-2 text-xs text-[#555B66] leading-relaxed line-clamp-2 flex-1">
                      {post.excerpt}
                    </p>
                    <Link
                      to={`/post/${post.slug}`}
                      className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#111318] group-hover:text-[#1D4ED8] transition-colors"
                    >
                      Read More
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Main Feed + Sidebar */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
          {/* Articles Column */}
          <div className="lg:col-span-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E4E5E9]">
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#111318]">
                Latest Publications
              </h2>

              {/* Interactive Category Filter Controls */}
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="tablist"
                aria-label="Filter posts by category"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-[#111318] text-white'
                      : 'bg-[#F2F3F5] text-[#434955] hover:bg-[#E4E5E9]'
                  }`}
                >
                  All
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat.slug);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      selectedCategory === cat.slug
                        ? 'bg-[#111318] text-white'
                        : 'bg-[#F2F3F5] text-[#434955] hover:bg-[#E4E5E9]'
                    }`}
                  >
                    {cat.name.replace(' Prompts', '')}
                  </button>
                ))}
              </div>
            </div>

            {loading && posts.length === 0 ? (
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-80 rounded-lg border border-[#E4E5E9] bg-white animate-pulse"
                  />
                ))}
              </div>
            ) : visiblePosts.length === 0 ? (
              <div className="mt-6 bg-white border border-[#E4E5E9] rounded-lg p-10 text-center">
                <p className="font-display font-semibold text-lg text-[#111318]">
                  No posts found in this category yet.
                </p>
                <p className="mt-2 text-sm text-[#555B66]">
                  Check another category or browse all publications.
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className="mt-5 px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors cursor-pointer"
                >
                  Show all posts
                </button>
              </div>
            ) : (
              <>
                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {visiblePosts.map((post) => (
                    <PostCard key={post.id} post={post} />
                  ))}
                </div>

                {hasMore && (
                  <div className="mt-8 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                      className="px-6 py-2.5 text-sm font-medium border border-[#D4D7DE] bg-white text-[#111318] rounded-md hover:border-[#111318] hover:bg-[#F2F3F5] transition-colors cursor-pointer"
                    >
                      Load More Posts
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Sidebar Column */}
          <div className="lg:col-span-4">
            <Sidebar />
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
