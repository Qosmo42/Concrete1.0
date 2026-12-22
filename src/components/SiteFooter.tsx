import React from 'react';
import { Link } from 'react-router-dom';
import { useSiteData } from '../context/SiteDataContext';
import { BrandLogo } from './BrandLogo';
import { formatDisplayDate, getSafeHref } from '../utils/sanitize';

export const SiteFooter: React.FC = () => {
  const { settings, posts, categories } = useSiteData();
  const recentPosts = posts.slice(0, 4);
  const year = new Date().getFullYear();

  return (
    <footer className="mt-20 border-t border-[#E4E5E9] bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
        {/* Column 1: Brand & Mission */}
        <div>
          <Link to="/" className="inline-flex">
            <BrandLogo siteName={settings.siteName} compact />
          </Link>
          <p className="mt-4 text-sm text-[#555B66] leading-relaxed max-w-xs">
            {settings.tagline}. Original prompts, editing templates, practical apps, and hardware tips tested for everyday creators.
          </p>
          <div className="mt-5 flex items-center gap-4 text-xs font-medium text-[#555B66]">
            {settings.socialLinks.map((soc) => (
              <a
                key={soc.id}
                href={getSafeHref(soc.url, '#')}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#111318] transition-colors"
              >
                {soc.platform}
              </a>
            ))}
          </div>
        </div>

        {/* Column 2: Recent Posts */}
        <div>
          <h3 className="font-display text-sm font-semibold text-[#111318] tracking-tight">
            Recent Posts
          </h3>
          <ul className="mt-4 space-y-3">
            {recentPosts.map((post) => (
              <li key={post.id}>
                <Link
                  to={`/post/${post.slug}`}
                  className="block group"
                >
                  <span className="text-sm text-[#242830] group-hover:text-[#1D4ED8] transition-colors leading-snug line-clamp-1">
                    {post.title}
                  </span>
                  <span className="block text-xs text-[#6B7280] mt-0.5 tabular-nums">
                    {formatDisplayDate(post.publishedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Column 3: Popular Categories */}
        <div>
          <h3 className="font-display text-sm font-semibold text-[#111318] tracking-tight">
            Categories
          </h3>
          <ul className="mt-4 space-y-2.5 text-sm">
            {categories.map((cat) => {
              const count = posts.filter((p) => p.categorySlug === cat.slug).length;
              return (
                <li key={cat.id} className="flex items-center justify-between gap-3">
                  <Link
                    to={`/category/${cat.slug}`}
                    className="text-[#434955] hover:text-[#1D4ED8] transition-colors"
                  >
                    {cat.name}
                  </Link>
                  <span className="font-mono text-xs text-[#6B7280] tabular-nums">
                    {count}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Column 4: Useful Links */}
        <div>
          <h3 className="font-display text-sm font-semibold text-[#111318] tracking-tight">
            Useful Links
          </h3>
          <ul className="mt-4 space-y-2.5 text-sm">
            {settings.footerLinks.map((item) => (
              <li key={item.id}>
                <Link
                  to={item.href}
                  className="text-[#434955] hover:text-[#1D4ED8] transition-colors"
                >
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <a
                href="/sitemap.xml"
                className="text-[#434955] hover:text-[#1D4ED8] transition-colors"
              >
                Sitemap (XML)
              </a>
            </li>
            <li className="pt-1">
              <Link
                to="/admin"
                className="text-[#1D4ED8] font-medium hover:text-[#1E40AF] transition-colors"
              >
                Admin Dashboard
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[#E4E5E9] bg-[#FAFAFA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6B7280]">
          <p>© {year} {settings.siteName}. All rights reserved.</p>
          <p>Contact: {settings.contactEmail}</p>
        </div>
      </div>
    </footer>
  );
};
