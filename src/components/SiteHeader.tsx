import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Menu, Search, X } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { BrandLogo } from './BrandLogo';

export const SiteHeader: React.FC = () => {
  const { settings } = useSiteData();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [queryText, setQueryText] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [searchOpen]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = queryText.trim();
    if (!trimmed) return;
    setSearchOpen(false);
    setMobileOpen(false);
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E4E5E9]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="whitespace-nowrap shrink-0 focus-visible:rounded"
          aria-label={`${settings.siteName} home`}
        >
          <BrandLogo siteName={settings.siteName} />
        </Link>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 text-[13.5px] font-medium text-[#434955]"
        >
          {settings.navLinks.map((item) => (
            <NavLink
              key={item.id}
              to={item.href}
              end={item.href === '/'}
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                  isActive
                    ? 'text-[#111318] border-[#1D4ED8]'
                    : 'border-transparent hover:text-[#111318] hover:border-[#D0D4DC]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Zone 3: Compact Search trigger + Mobile Menu button */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            aria-label={searchOpen ? 'Close search' : 'Search articles'}
            aria-expanded={searchOpen}
            className="inline-flex items-center justify-center gap-2 h-10 px-3 text-sm font-medium text-[#111318] border border-[#E4E5E9] rounded-md bg-white hover:bg-[#F2F3F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            <span className="hidden sm:inline">Search</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 text-[#111318] border border-[#E4E5E9] rounded-md bg-white hover:bg-[#F2F3F5] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Expandable Inline Search Bar */}
      {searchOpen && (
        <div className="border-t border-[#E4E5E9] bg-[#FAFAFA]">
          <form
            onSubmit={handleSearchSubmit}
            className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center gap-3"
          >
            <Search className="w-4 h-4 text-[#555B66] shrink-0" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search AI video prompts, photo prompts, templates, tech guides..."
              className="flex-1 bg-transparent text-sm text-[#111318] placeholder:text-[#737A87] focus:outline-none py-1.5"
              aria-label="Search keyword"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Find Posts
            </button>
          </form>
        </div>
      )}

      {/* Responsive Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden border-t border-[#E4E5E9] bg-white px-4 sm:px-6 py-4 space-y-1"
        >
          {settings.navLinks.map((item) => (
            <NavLink
              key={item.id}
              to={item.href}
              end={item.href === '/'}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#F2F3F5] text-[#1D4ED8]'
                    : 'text-[#111318] hover:bg-[#F2F3F5]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          <div className="pt-3 mt-3 border-t border-[#E4E5E9] grid grid-cols-2 gap-1">
            {settings.footerLinks.map((item) => (
              <Link
                key={item.id}
                to={item.href}
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2 text-xs font-medium text-[#555B66] hover:text-[#111318]"
              >
                {item.label}
              </Link>
            ))}
            <Link
              to="/admin"
              onClick={() => setMobileOpen(false)}
              className="px-3 py-2 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
            >
              Admin Dashboard
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
};
