"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  Menu,
  X,
  MessageCircle,
  Phone,
  MapPin,
  ArrowUpRight,
} from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { CATEGORIES, PRODUCTS, SITE_CONFIG, formatPrice } from "@/data/site";
import { buildGeneralWhatsAppUrl } from "@/lib/whatsapp";

const NAV_LINKS = [
  { label: "Home", href: "/" },
  { label: "Shop", href: "/shop" },
  { label: "Solutions", href: "/#solutions" },
  { label: "Brands", href: "/#brands" },
  { label: "Contact", href: "/#contact" },
];

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const searchResults = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return PRODUCTS.slice(0, 5);
    return PRODUCTS.filter(
      (p) =>
        p.name.toLowerCase().includes(trimmed) ||
        p.brand.toLowerCase().includes(trimmed) ||
        p.categoryLabel.toLowerCase().includes(trimmed) ||
        p.sku.toLowerCase().includes(trimmed) ||
        p.specLine.toLowerCase().includes(trimmed)
    ).slice(0, 6);
  }, [query]);

  return (
    <>
      {/* Clean Top Utility Strip */}
      <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-ice)] text-[var(--ink-slate)]">
        <div className="mx-auto flex h-9 max-w-[1320px] items-center justify-between px-6 text-xs lg:px-12">
          <p className="truncate tracking-[0.04em]">{SITE_CONFIG.tagline}</p>
          <div className="hidden items-center gap-6 sm:flex">
            <span className="inline-flex items-center gap-1.5 text-[var(--ink-muted)]">
              <MapPin className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" />
              {SITE_CONFIG.location}
            </span>
            <a
              href={SITE_CONFIG.phoneHref}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-[var(--ink-navy)] tabular-nums"
            >
              <Phone className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" />
              {SITE_CONFIG.phoneDisplay}
            </a>
          </div>
        </div>
      </div>

      {/* Main Sticky Editorial Header */}
      <header
        className={`sticky top-0 z-50 border-b transition-all duration-300 ${
          scrolled
            ? "border-[var(--border-hairline)] bg-white/95 shadow-[0_6px_28px_-18px_rgba(8,21,41,0.16)] backdrop-blur-md"
            : "border-[var(--border-hairline)]/80 bg-white/98"
        }`}
      >
        <div className="mx-auto flex h-20 max-w-[1320px] items-center justify-between px-6 lg:px-12">
          {/* Brand Logo */}
          <Link
            href="/"
            className="flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-cobalt)]"
            aria-label="Tech Tears Ltd. Home"
          >
            <BrandLogo variant="light" className="h-11 w-auto sm:h-12" />
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-9 md:flex" aria-label="Main navigation">
            {NAV_LINKS.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : item.href === "/shop"
                    ? pathname.startsWith("/shop") || pathname.startsWith("/products")
                    : false;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  data-active={isActive}
                  className={`nav-underline text-[15px] tracking-[0.01em] transition-colors ${
                    isActive
                      ? "font-medium text-[var(--ink-navy)]"
                      : "text-[var(--ink-slate)] hover:text-[var(--ink-navy)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-ice)]/70 px-3.5 text-sm text-[var(--ink-slate)] transition-all hover:border-[var(--ink-navy)]/30 hover:bg-[var(--bg-ice)] hover:text-[var(--ink-navy)]"
              aria-label="Search hardware catalog"
            >
              <Search className="h-4 w-4" />
              <span className="hidden lg:inline">Search</span>
              <kbd className="hidden rounded border border-[var(--border-hairline)] bg-white px-1.5 py-0.5 text-[10px] text-[var(--ink-muted)] lg:inline">
                ⌘K
              </kbd>
            </button>

            <a
              href={buildGeneralWhatsAppUrl("Hardware & Pricing Inquiry")}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden h-10 items-center gap-2 rounded-full bg-[var(--ink-navy)] px-5 text-sm text-white transition-all duration-300 hover:bg-[var(--accent-cobalt)] sm:inline-flex"
            >
              <MessageCircle className="h-4 w-4" />
              <span>WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--ink-navy)] md:hidden"
              aria-label="Toggle menu"
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden border-t border-[var(--border-hairline)] bg-white md:hidden"
            >
              <div className="flex flex-col space-y-1 px-6 py-6">
                {NAV_LINKS.map((item) => (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className="border-b border-[var(--border-hairline)]/60 py-3 font-display text-lg text-[var(--ink-navy)]"
                  >
                    {item.label}
                  </Link>
                ))}
                <div className="pt-4">
                  <a
                    href={buildGeneralWhatsAppUrl("Hardware Inquiry")}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--ink-navy)] px-5 py-3 text-sm text-white"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Inquire on WhatsApp</span>
                  </a>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Quick Search Modal */}
      <AnimatePresence>
        {searchOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[80] flex items-start justify-center bg-[#040B16]/55 px-4 pt-20 backdrop-blur-sm sm:pt-28"
            onClick={() => setSearchOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl overflow-hidden border border-[var(--border-hairline)] bg-white shadow-2xl"
            >
              <div className="flex items-center gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
                <Search className="h-5 w-5 text-[var(--ink-muted)]" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search laptops, printers, SKUs, or brands..."
                  className="w-full bg-transparent text-base text-[var(--ink-navy)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  className="rounded-full p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-ice)] hover:text-[var(--ink-navy)]"
                  aria-label="Close search"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Quick Categories */}
              <div className="flex flex-wrap gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-ice)]/60 px-5 py-3">
                {CATEGORIES.map((cat) => (
                  <Link
                    key={cat.id}
                    href={`/shop?category=${cat.id}`}
                    onClick={() => setSearchOpen(false)}
                    className="rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1 text-xs text-[var(--ink-slate)] transition-colors hover:border-[var(--accent-cobalt)] hover:text-[var(--accent-cobalt)]"
                  >
                    {cat.shortLabel}
                  </Link>
                ))}
              </div>

              {/* Results */}
              <div className="max-h-[380px] divide-y divide-[var(--border-hairline)]/70 overflow-y-auto">
                {searchResults.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <p className="font-display text-lg text-[var(--ink-navy)]">
                      No matching hardware found
                    </p>
                    <p className="mt-1 text-sm text-[var(--ink-muted)]">
                      Need a specific model? Ask our team directly on WhatsApp.
                    </p>
                    <a
                      href={buildGeneralWhatsAppUrl(`Sourcing Request: ${query}`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 inline-flex items-center gap-2 rounded-full bg-[var(--ink-navy)] px-5 py-2.5 text-sm text-white hover:bg-[var(--accent-cobalt)]"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Request on WhatsApp
                    </a>
                  </div>
                ) : (
                  searchResults.map((product) => (
                    <Link
                      key={product.id}
                      href={`/products/${product.slug}`}
                      onClick={() => setSearchOpen(false)}
                      className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[var(--bg-ice)]"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="relative h-12 w-16 shrink-0 overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-ice)]">
                          <Image
                            src={product.image}
                            alt={product.name}
                            fill
                            sizes="64px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-display text-base text-[var(--ink-navy)]">
                            {product.name}
                          </p>
                          <p className="truncate text-xs text-[var(--ink-muted)]">
                            {product.brand} · {product.sku}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="text-sm font-medium text-[var(--ink-navy)] tabular-nums">
                          {formatPrice(product.price)}
                        </span>
                        <ArrowUpRight className="h-4 w-4 text-[var(--ink-muted)]" />
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
