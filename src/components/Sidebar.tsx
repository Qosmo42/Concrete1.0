import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { formatDisplayDate } from '../utils/sanitize';

export const Sidebar: React.FC = () => {
  const { posts, categories, settings } = useSiteData();
  const [term, setTerm] = useState('');
  const navigate = useNavigate();

  const recent = posts.slice(0, 5);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!term.trim()) return;
    navigate(`/search?q=${encodeURIComponent(term.trim())}`);
  };

  return (
    <aside className="space-y-8" aria-label="Blog sidebar">
      {/* Keyword Search */}
      <div className="bg-white border border-[#E4E5E9] rounded-lg p-5">
        <h3 className="font-display text-sm font-semibold text-[#111318] tracking-tight">
          Search Prem Editor
        </h3>
        <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
          <input
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Keyword..."
            aria-label="Search posts"
            className="flex-1 min-w-0 px-3 py-2 text-sm border border-[#E4E5E9] rounded-md bg-[#FAFAFA] text-[#111318] placeholder:text-[#737A87] focus:outline-none focus:border-[#1D4ED8]"
          />
          <button
            type="submit"
            aria-label="Submit search"
            className="inline-flex items-center justify-center px-3 py-2 bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors cursor-pointer shrink-0"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Recent Posts */}
      <div className="bg-white border border-[#E4E5E9] rounded-lg p-5">
        <h3 className="font-display text-sm font-semibold text-[#111318] tracking-tight">
          Recent Posts
        </h3>
        <ul className="mt-4 divide-y divide-[#ECEEF2]">
          {recent.map((post) => (
            <li key={post.id} className="py-3 first:pt-0 last:pb-0">
              <Link to={`/post/${post.slug}`} className="group block">
                <p className="text-sm font-medium text-[#111318] group-hover:text-[#1D4ED8] leading-snug transition-colors line-clamp-2">
                  {post.title}
                </p>
                <p className="mt-1 text-xs text-[#6B7280] tabular-nums">
                  {post.categoryName} · {formatDisplayDate(post.publishedAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {/* Popular Categories */}
      <div className="bg-white border border-[#E4E5E9] rounded-lg p-5">
        <h3 className="font-display text-sm font-semibold text-[#111318] tracking-tight">
          Popular Categories
        </h3>
        <ul className="mt-3 space-y-2">
          {categories.map((cat) => {
            const count = posts.filter((p) => p.categorySlug === cat.slug).length;
            return (
              <li key={cat.id} className="flex items-center justify-between text-sm py-1">
                <Link
                  to={`/category/${cat.slug}`}
                  className="text-[#434955] hover:text-[#1D4ED8] transition-colors"
                >
                  {cat.name}
                </Link>
                <span className="font-mono text-xs text-[#6B7280] tabular-nums">{count}</span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Useful Links */}
      <div className="bg-white border border-[#E4E5E9] rounded-lg p-5">
        <h3 className="font-display text-sm font-semibold text-[#111318] tracking-tight">
          Useful Links
        </h3>
        <ul className="mt-3 space-y-2 text-sm">
          {settings.footerLinks.map((link) => (
            <li key={link.id}>
              <Link
                to={link.href}
                className="text-[#434955] hover:text-[#1D4ED8] transition-colors"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
};
