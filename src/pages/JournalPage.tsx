import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Share2 } from 'lucide-react';
import { JOURNAL_ARTICLES, type JournalArticle } from '../data/stores';
import { usePageMeta } from '../context/StoreContext';
import { CakeImage } from '../components/CakeImage';

const BLOG_CATS: Array<'All' | JournalArticle['category']> = [
  'All',
  'Celebration Guides',
  'Behind the Bakery',
  'Flavour Notes',
];

export function JournalPage() {
  const { slug } = useParams<{ slug: string }>();
  const [category, setCategory] = useState<'All' | JournalArticle['category']>('All');
  const [copied, setCopied] = useState(false);

  const selectedArticle = slug ? JOURNAL_ARTICLES.find((a) => a.slug === slug) : undefined;

  usePageMeta(
    selectedArticle ? `${selectedArticle.title} | OneBakeVilla Journal` : 'The Bakery Journal | OneBakeVilla',
    selectedArticle?.excerpt ?? 'Celebration planning tips, cake size guides, and stories from the OneBakeVilla kitchen.'
  );

  const handleShare = async () => {
    try {
      await navigator.clipboard?.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(true);
    }
  };

  if (selectedArticle) {
    const related = JOURNAL_ARTICLES.filter((a) => a.slug !== selectedArticle.slug).slice(0, 3);
    return (
      <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-10">
        <Link
          to="/blogs/news"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#47180e] dark:text-[#E8A889] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Journal</span>
        </Link>

        <header className="space-y-4">
          <p className="text-xs font-medium text-[#6B625B] dark:text-[#BFAEA6]">
            <span className="text-[#47180e] dark:text-[#E8A889] font-semibold">{selectedArticle.category}</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span>{selectedArticle.date}</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span>{selectedArticle.readTime}</span>
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA] leading-tight">
            {selectedArticle.title}
          </h1>
          <div className="flex items-center justify-between pt-2">
            <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6]">By {selectedArticle.author}</p>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-black/15 dark:border-white/15 text-xs font-semibold cursor-pointer hover:bg-[#F8F4EE] dark:hover:bg-[#271A16]"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{copied ? 'Link Copied' : 'Share Article'}</span>
            </button>
          </div>
        </header>

        <div className="aspect-[16/9] rounded-3xl overflow-hidden bg-[#F8F4EE] dark:bg-[#1D1310]">
          <CakeImage
            src={selectedArticle.image}
            alt={selectedArticle.title}
            priority
            className="w-full h-full object-cover"
          />
        </div>

        <div className="space-y-5 text-base text-[#1A1715]/90 dark:text-[#F5EFEA]/90 leading-relaxed max-w-3xl">
          {selectedArticle.body.map((para, idx) => (
            <p key={idx}>{para}</p>
          ))}
        </div>

        <section className="pt-10 border-t border-black/10 dark:border-white/10 space-y-5">
          <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">More from the Journal</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {related.map((post) => (
              <Link
                key={post.slug}
                to={`/blogs/news/${post.slug}`}
                className="group rounded-2xl bg-[#F8F4EE] dark:bg-[#1D1310] overflow-hidden border border-black/[0.06] dark:border-white/[0.08]"
              >
                <div className="aspect-[4/3] overflow-hidden">
                  <CakeImage
                    src={post.image}
                    alt={post.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#47180e] dark:text-[#E8A889]">{post.category}</p>
                  <h3 className="font-display text-sm font-bold text-[#1A1715] dark:text-[#F5EFEA] group-hover:text-[#47180e] dark:group-hover:text-[#E8A889]">
                    {post.title}
                  </h3>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </article>
    );
  }

  const featured = JOURNAL_ARTICLES.find((a) => a.featured) ?? JOURNAL_ARTICLES[0];
  const listing = JOURNAL_ARTICLES.filter((a) => {
    if (category !== 'All' && a.category !== category) return false;
    return true;
  });

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-12">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889] mb-1.5">
          Stories &amp; Guides
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
          The OneBakeVilla Journal
        </h1>
        <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] mt-2">
          Portion guides, pastry craft notes, and celebration inspiration from our bakery studio.
        </p>
      </div>

      {/* Featured Article */}
      <Link
        to={`/blogs/news/${featured.slug}`}
        className="group grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden bg-[#F8F4EE] dark:bg-[#1D1310] border border-black/[0.07] dark:border-white/[0.08] items-stretch"
      >
        <div className="lg:col-span-6 aspect-[4/3] lg:aspect-auto overflow-hidden">
          <CakeImage
            src={featured.image}
            alt={featured.title}
            priority
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        </div>
        <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center space-y-4">
          <p className="text-xs font-medium text-[#6B625B] dark:text-[#BFAEA6]">
            <span className="text-[#47180e] dark:text-[#E8A889] font-semibold">Featured · {featured.category}</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span>{featured.readTime}</span>
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1715] dark:text-[#F5EFEA] group-hover:text-[#47180e] dark:group-hover:text-[#E8A889] transition-colors">
            {featured.title}
          </h2>
          <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">{featured.excerpt}</p>
          <span className="text-xs font-semibold text-[#47180e] dark:text-[#E8A889]">Read Article →</span>
        </div>
      </Link>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-2">
        {BLOG_CATS.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              category === cat
                ? 'bg-[#47180e] dark:bg-[#7D2E1D] text-white'
                : 'bg-[#F8F4EE] dark:bg-[#1D1310] text-[#6B625B] dark:text-[#BFAEA6] hover:text-[#1A1715] dark:hover:text-[#F5EFEA]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {listing.map((article) => (
          <Link
            key={article.slug}
            to={`/blogs/news/${article.slug}`}
            className="group rounded-2xl overflow-hidden bg-white dark:bg-[#1A110E] border border-black/[0.08] dark:border-white/[0.08] flex flex-col hover:shadow-md transition-all"
          >
            <div className="aspect-[4/3] bg-[#F8F4EE] dark:bg-[#271A16] overflow-hidden">
              <CakeImage
                src={article.image}
                alt={article.title}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            </div>
            <div className="p-5 flex-1 flex flex-col justify-between gap-3">
              <div>
                <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6]">
                  <span className="font-semibold text-[#47180e] dark:text-[#E8A889]">{article.category}</span>
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  <span>{article.readTime}</span>
                </p>
                <h3 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA] mt-1.5 group-hover:text-[#47180e] dark:group-hover:text-[#E8A889] transition-colors">
                  {article.title}
                </h3>
                <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-2 line-clamp-2 leading-relaxed">
                  {article.excerpt}
                </p>
              </div>
              <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                {article.date}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
