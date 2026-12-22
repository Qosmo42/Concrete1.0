import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowUpRight, Check, Download, Share2 } from 'lucide-react';
import { PostCard } from '../components/PostCard';
import { PostThumbnail } from '../components/PostThumbnail';
import { PromptBlockCard } from '../components/PromptBlockCard';
import { PublicLayout } from '../components/PublicLayout';
import { SeoHead } from '../components/SeoHead';
import { Sidebar } from '../components/Sidebar';
import { useSiteData } from '../context/SiteDataContext';
import {
  formatDisplayDate,
  formatNumber,
  getSafeHref,
  getSafeVideoEmbedUrl,
  sanitizeRichHtml,
} from '../utils/sanitize';

export const PostDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { posts, settings } = useSiteData();
  const [copiedLink, setCopiedLink] = useState(false);

  const post = posts.find((p) => p.slug === slug);

  const relatedPosts = useMemo(() => {
    if (!post) return [];
    const sameCategory = posts.filter((p) => p.id !== post.id && p.categorySlug === post.categorySlug);
    const others = posts.filter((p) => p.id !== post.id && p.categorySlug !== post.categorySlug);
    return [...sameCategory, ...others].slice(0, 3);
  }, [posts, post]);

  if (!post) {
    return (
      <PublicLayout>
        <SeoHead title="Article Not Found" description="The requested post could not be found on Prem Editor." />
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
          <h1 className="font-display text-3xl font-bold text-[#111318]">Article not found</h1>
          <p className="mt-3 text-sm text-[#555B66]">
            This guide may have been moved, unpublished, or renamed.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex px-5 py-2.5 text-sm font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors"
          >
            Return to Homepage
          </Link>
        </div>
      </PublicLayout>
    );
  }

  const safeHtml = sanitizeRichHtml(post.contentHtml);
  const videoEmbedUrl = getSafeVideoEmbedUrl(post.featuredVideoUrl);
  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(post.title);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const input = document.createElement('input');
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.seoTitle || post.title,
    description: post.seoDescription || post.excerpt,
    author: { '@type': 'Person', name: post.authorName },
    publisher: { '@type': 'Organization', name: settings.siteName },
    datePublished: post.publishedAt,
    mainEntityOfPage: shareUrl,
  };

  return (
    <PublicLayout>
      <SeoHead
        title={post.seoTitle || post.title}
        description={post.seoDescription || post.excerpt}
        type="article"
        image={post.featuredImage}
        jsonLd={jsonLd}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-10">
        <nav aria-label="Breadcrumb" className="text-xs text-[#6B7280] flex flex-wrap items-center gap-2">
          <Link to="/" className="hover:text-[#111318]">
            Home
          </Link>
          <span aria-hidden="true">/</span>
          <Link to={`/category/${post.categorySlug}`} className="hover:text-[#111318]">
            {post.categoryName}
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-[#111318] font-medium truncate max-w-[260px] sm:max-w-md">
            {post.title}
          </span>
        </nav>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
          <article className="lg:col-span-8 min-w-0">
            {/* Article Header */}
            <header className="pb-6 border-b border-[#E4E5E9]">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#555B66]">
                <Link
                  to={`/category/${post.categorySlug}`}
                  className="font-semibold text-[#1D4ED8] hover:text-[#1E40AF]"
                >
                  {post.categoryName}
                </Link>
                <span aria-hidden="true">·</span>
                <time dateTime={post.publishedAt} className="tabular-nums">
                  {formatDisplayDate(post.publishedAt)}
                </time>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{post.readTimeMinutes} min read</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatNumber(post.views)} views</span>
              </div>

              <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] leading-[1.15]">
                {post.title}
              </h1>

              <p className="mt-4 text-base sm:text-lg text-[#555B66] leading-relaxed">
                {post.excerpt}
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
                <span className="text-sm font-medium text-[#111318]">
                  By {post.authorName}
                </span>

                {/* Social Sharing */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs text-[#6B7280] mr-1">
                    <Share2 className="w-3.5 h-3.5" />
                    Share
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#E4E5E9] bg-white rounded-md text-[#111318] hover:bg-[#F2F3F5] cursor-pointer"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : null}
                    {copiedLink ? 'Copied' : 'Copy link'}
                  </button>
                  <a
                    href={`https://x.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 text-xs font-medium border border-[#E4E5E9] bg-white rounded-md text-[#111318] hover:bg-[#F2F3F5]"
                  >
                    X
                  </a>
                  <a
                    href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 text-xs font-medium border border-[#E4E5E9] bg-white rounded-md text-[#111318] hover:bg-[#F2F3F5]"
                  >
                    LinkedIn
                  </a>
                  <a
                    href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 text-xs font-medium border border-[#E4E5E9] bg-white rounded-md text-[#111318] hover:bg-[#F2F3F5]"
                  >
                    WhatsApp
                  </a>
                </div>
              </div>
            </header>

            {/* Featured Media (Image or Safe Video Embed) */}
            <div className="mt-8">
              {videoEmbedUrl ? (
                <div className="aspect-[16/9] w-full rounded-lg overflow-hidden border border-[#E4E5E9] bg-[#111318]">
                  <iframe
                    src={videoEmbedUrl}
                    title={post.title}
                    loading="lazy"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>
              ) : (
                <PostThumbnail
                  src={post.featuredImage}
                  alt={post.title}
                  categorySlug={post.categorySlug}
                  title={post.title}
                  className="aspect-[16/9] rounded-lg border border-[#E4E5E9]"
                  priority
                />
              )}
            </div>

            {/* Sanitized Article Content */}
            <div
              className="mt-8 article-prose max-w-none"
              dangerouslySetInnerHTML={{ __html: safeHtml }}
            />

            {/* Copyable AI Prompt Blocks */}
            {post.promptBlocks && post.promptBlocks.length > 0 && (
              <section className="mt-12 pt-8 border-t border-[#E4E5E9]">
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#111318]">
                  Copyable Prompts
                </h2>
                <p className="mt-1.5 text-sm text-[#555B66]">
                  Click Copy prompt to grab the full instruction block, including optional negative prompts.
                </p>
                <div className="mt-6 space-y-5">
                  {post.promptBlocks.map((block, i) => (
                    <PromptBlockCard key={block.id} block={block} index={i} />
                  ))}
                </div>
              </section>
            )}

            {/* Downloadable Resources */}
            {post.resources && post.resources.length > 0 && (
              <section className="mt-12 pt-8 border-t border-[#E4E5E9]">
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#111318]">
                  Resources &amp; Downloads
                </h2>
                <ul className="mt-5 divide-y divide-[#E4E5E9] border border-[#E4E5E9] bg-white rounded-lg overflow-hidden">
                  {post.resources.map((res) => {
                    const href = getSafeHref(res.url, '#');
                    const isExternal = href.startsWith('http');
                    return (
                      <li key={res.id}>
                        {isExternal ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-[#F6F7F9] transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#111318] truncate">
                                {res.label}
                              </p>
                              <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                                {res.fileType} · {res.sizeLabel}
                              </p>
                            </div>
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] whitespace-nowrap shrink-0">
                              Open
                              <ArrowUpRight className="w-4 h-4" />
                            </span>
                          </a>
                        ) : (
                          <Link
                            to={href}
                            className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-[#F6F7F9] transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#111318] truncate">
                                {res.label}
                              </p>
                              <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                                {res.fileType} · {res.sizeLabel}
                              </p>
                            </div>
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] whitespace-nowrap shrink-0">
                              Access
                              <Download className="w-4 h-4" />
                            </span>
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Topic Tags */}
            {post.tags && post.tags.length > 0 && (
              <div className="mt-10 pt-6 border-t border-[#E4E5E9] flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-[#555B66]">
                <span className="font-semibold text-[#111318]">Topics:</span>
                {post.tags.map((t, idx) => (
                  <React.Fragment key={t}>
                    <Link
                      to={`/search?q=${encodeURIComponent(t)}`}
                      className="hover:text-[#1D4ED8] transition-colors"
                    >
                      {t}
                    </Link>
                    {idx < post.tags.length - 1 && <span aria-hidden="true">·</span>}
                  </React.Fragment>
                ))}
              </div>
            )}

            {/* Related Posts */}
            {relatedPosts.length > 0 && (
              <section className="mt-14 pt-8 border-t border-[#E4E5E9]">
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#111318]">
                  Related Posts
                </h2>
                <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-5">
                  {relatedPosts.map((rel) => (
                    <PostCard key={rel.id} post={rel} />
                  ))}
                </div>
              </section>
            )}
          </article>

          <div className="lg:col-span-4">
            <Sidebar />
          </div>
        </div>
      </div>
    </PublicLayout>
  );
};
