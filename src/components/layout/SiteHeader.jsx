"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Menu, Search, X, ArrowRight, Mail } from "lucide-react";
import { CrescentLogo } from "@/components/ui/GeometricMotifs";
import { NewsletterModal } from "./NewsletterModal";

export function SiteHeader({
  locationsLabel,
  offices,
  practiceAreas,
}) {
  const pathname = usePathname();
  const [desktopMenuState, setDesktopMenuState] = useState({ path: pathname, menu: null });
  const [mobileDrawerState, setMobileDrawerState] = useState({ path: pathname, open: false });
  const [mobileAccordion, setMobileAccordion] = useState(null);
  const [newsletterOpen, setNewsletterOpen] = useState(false);
  const headerRef = useRef(null);
  const closeTimerRef = useRef(null);

  const openDesktopMenu =
    desktopMenuState.path === pathname ? desktopMenuState.menu : null;
  const mobileDrawerOpen =
    mobileDrawerState.path === pathname ? mobileDrawerState.open : false;

  const setOpenDesktopMenu = (updater) => {
    setDesktopMenuState((prev) => {
      const current = prev.path === pathname ? prev.menu : null;
      const next = typeof updater === "function" ? updater(current) : updater;
      return { path: pathname, menu: next };
    });
  };

  const setMobileDrawerOpen = (updater) => {
    setMobileDrawerState((prev) => {
      const current = prev.path === pathname ? prev.open : false;
      const next = typeof updater === "function" ? updater(current) : updater;
      return { path: pathname, open: next };
    });
  };

  const locationTokens = locationsLabel
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);

  // Close desktop dropdown on outside click or Escape
  useEffect(() => {
    function handleOutside(e) {
      if (headerRef.current && !headerRef.current.contains(e.target)) {
        setDesktopMenuState({ path: pathname, menu: null });
      }
    }
    function handleKey(e) {
      if (e.key === "Escape") {
        setDesktopMenuState({ path: pathname, menu: null });
        setMobileDrawerState({ path: pathname, open: false });
      }
    }
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [pathname]);

  // Lock body scroll when mobile drawer is open
  useEffect(() => {
    if (mobileDrawerOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileDrawerOpen]);

  function handleMouseEnter(menu) {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    setOpenDesktopMenu(menu);
  }

  function handleMouseLeave() {
    closeTimerRef.current = setTimeout(() => {
      setOpenDesktopMenu(null);
    }, 140);
  }

  function toggleDesktopMenu(menu) {
    setOpenDesktopMenu((prev) => (prev === menu ? null : menu));
  }

  function toggleMobileAccordion(key) {
    setMobileAccordion((prev) => (prev === key ? null : key));
  }

  return (
    <>
      <header
        ref={headerRef}
        className="sticky top-0 z-40 w-full bg-[#001C48] text-white border-b border-white/10"
      >
        {/* Top Utility Strip on Desktop / Tablet */}
        <div className="hidden lg:block border-b border-white/10">
          <div className="max-w-7xl mx-auto px-6 xl:px-8 h-9 flex items-center justify-end gap-6 text-[11px] tracking-[0.16em] uppercase">
            <div className="flex items-center gap-3 text-white/60">
              <span>Our Locations:</span>
              <div className="flex items-center gap-2.5">
                {locationTokens.map((loc, index) => (
                  <React.Fragment key={loc}>
                    {index > 0 && <span className="text-white/30">|</span>}
                    <Link
                      href={`/contact?office=${encodeURIComponent(loc.toLowerCase())}`}
                      className="text-[#18D2D8] hover:text-[#9AF4EE] font-semibold transition-colors"
                    >
                      {loc}
                    </Link>
                  </React.Fragment>
                ))}
              </div>
            </div>
            <span className="text-white/20">|</span>
            <button
              type="button"
              onClick={() => setNewsletterOpen(true)}
              className="inline-flex items-center gap-1.5 text-white/80 hover:text-[#9AF4EE] transition-colors cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 text-[#18D2D8]" />
              <span>Briefings</span>
            </button>
          </div>
        </div>

        {/* Main Navigation Row */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 xl:px-8 h-20 flex items-center justify-between gap-4">
          <CrescentLogo theme="light" locationsLabel={locationsLabel} />

          {/* Desktop & Tablet Navigation */}
          <nav
            aria-label="Main navigation"
            className="hidden lg:flex items-center gap-1 xl:gap-2"
          >
            {/* About Us Dropdown */}
            <div
              className="relative"
              onMouseEnter={() => handleMouseEnter("about")}
              onMouseLeave={handleMouseLeave}
            >
              <button
                type="button"
                aria-expanded={openDesktopMenu === "about"}
                onClick={() => toggleDesktopMenu("about")}
                className={`inline-flex items-center gap-1 px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  pathname.startsWith("/about")
                    ? "text-[#9AF4EE]"
                    : "text-white hover:text-[#18D2D8]"
                }`}
              >
                <span>About Us</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    openDesktopMenu === "about" ? "rotate-180 text-[#18D2D8]" : ""
                  }`}
                />
              </button>

              {openDesktopMenu === "about" && (
                <div className="absolute left-0 top-full pt-2 w-64 z-50">
                  <div className="bg-white text-[#001C48] shadow-2xl border border-[#D7E5EE] py-2">
                    <Link
                      href="/about"
                      className="block px-5 py-2.5 text-sm font-medium hover:bg-[#F2FBFB] hover:text-[#00337A] transition-colors"
                    >
                      Firm Overview
                    </Link>
                    <Link
                      href="/about#story"
                      className="block px-5 py-2.5 text-sm hover:bg-[#F2FBFB] hover:text-[#00337A] transition-colors"
                    >
                      Our Story &amp; Philosophy
                    </Link>
                    <Link
                      href="/about#values"
                      className="block px-5 py-2.5 text-sm hover:bg-[#F2FBFB] hover:text-[#00337A] transition-colors"
                    >
                      Mission, Values &amp; Standards
                    </Link>
                    <Link
                      href="/about#commitment"
                      className="block px-5 py-2.5 text-sm hover:bg-[#F2FBFB] hover:text-[#00337A] transition-colors"
                    >
                      Approach &amp; Commitment
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Practice Areas Mega Menu */}
            <div
              className="relative"
              onMouseEnter={() => handleMouseEnter("practice")}
              onMouseLeave={handleMouseLeave}
            >
              <button
                type="button"
                aria-expanded={openDesktopMenu === "practice"}
                onClick={() => toggleDesktopMenu("practice")}
                className={`inline-flex items-center gap-1 px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  pathname.startsWith("/practice-areas")
                    ? "text-[#9AF4EE]"
                    : "text-white hover:text-[#18D2D8]"
                }`}
              >
                <span>Practice Areas</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    openDesktopMenu === "practice" ? "rotate-180 text-[#18D2D8]" : ""
                  }`}
                />
              </button>

              {openDesktopMenu === "practice" && (
                <div className="absolute left-1/2 -translate-x-1/2 top-full pt-2 w-[min(680px,calc(100vw-2rem))] z-50">
                  <div className="bg-white text-[#001C48] shadow-2xl border border-[#D7E5EE] p-6">
                    <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#E5EEF4]">
                      <div>
                        <p className="font-serif italic text-base text-[#001C48]">
                          Legal Capabilities
                        </p>
                        <p className="text-xs text-[#4B5B73]">
                          Explore Crescent &amp; Co.&apos;s core practice groups
                        </p>
                      </div>
                      <Link
                        href="/practice-areas"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#00337A] hover:text-[#00C2D1]"
                      >
                        <span>All Practice Areas</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      {practiceAreas.map((area) => (
                        <Link
                          key={area.id}
                          href={`/practice-areas/${area.slug}`}
                          className="group p-3 border border-transparent hover:border-[#00C2D1]/40 hover:bg-[#F4FCFC] transition-all"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold text-[#001C48] group-hover:text-[#00337A]">
                              {area.name}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-[#00C2D1] opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                          <p className="mt-1 text-xs text-[#55637A] line-clamp-2">
                            {area.summary}
                          </p>
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Our People */}
            <Link
              href="/people"
              className={`px-3 py-2 text-sm font-medium transition-colors ${
                pathname.startsWith("/people")
                  ? "text-[#9AF4EE]"
                  : "text-white hover:text-[#18D2D8]"
              }`}
            >
              Our People
            </Link>

            {/* Insights Dropdown */}
            <div
              className="relative"
              onMouseEnter={() => handleMouseEnter("insights")}
              onMouseLeave={handleMouseLeave}
            >
              <button
                type="button"
                aria-expanded={openDesktopMenu === "insights"}
                onClick={() => toggleDesktopMenu("insights")}
                className={`inline-flex items-center gap-1 px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  pathname.startsWith("/insights")
                    ? "text-[#9AF4EE]"
                    : "text-white hover:text-[#18D2D8]"
                }`}
              >
                <span>Insights</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    openDesktopMenu === "insights" ? "rotate-180 text-[#18D2D8]" : ""
                  }`}
                />
              </button>

              {openDesktopMenu === "insights" && (
                <div className="absolute right-0 top-full pt-2 w-64 z-50">
                  <div className="bg-white text-[#001C48] shadow-2xl border border-[#D7E5EE] py-2">
                    <Link
                      href="/insights"
                      className="block px-5 py-2.5 text-sm font-semibold hover:bg-[#F2FBFB] hover:text-[#00337A]"
                    >
                      All Publications
                    </Link>
                    <Link
                      href="/insights?category=articles"
                      className="block px-5 py-2.5 text-sm hover:bg-[#F2FBFB] hover:text-[#00337A]"
                    >
                      Articles &amp; Analysis
                    </Link>
                    <Link
                      href="/insights?category=legal-updates"
                      className="block px-5 py-2.5 text-sm hover:bg-[#F2FBFB] hover:text-[#00337A]"
                    >
                      Legal Updates
                    </Link>
                    <Link
                      href="/insights?category=firm-news"
                      className="block px-5 py-2.5 text-sm hover:bg-[#F2FBFB] hover:text-[#00337A]"
                    >
                      Firm News
                    </Link>
                    <Link
                      href="/insights?category=case-commentary"
                      className="block px-5 py-2.5 text-sm hover:bg-[#F2FBFB] hover:text-[#00337A]"
                    >
                      Case Commentary
                    </Link>
                    <Link
                      href="/insights?type=VIDEO_INSIGHT"
                      className="block px-5 py-2.5 text-sm hover:bg-[#F2FBFB] hover:text-[#00337A]"
                    >
                      Insight Videos
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Contact / Offices Dropdown */}
            <div
              className="relative"
              onMouseEnter={() => handleMouseEnter("contact")}
              onMouseLeave={handleMouseLeave}
            >
              <button
                type="button"
                aria-expanded={openDesktopMenu === "contact"}
                onClick={() => toggleDesktopMenu("contact")}
                className={`inline-flex items-center gap-1 px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  pathname.startsWith("/contact")
                    ? "text-[#9AF4EE]"
                    : "text-white hover:text-[#18D2D8]"
                }`}
              >
                <span>Contact</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    openDesktopMenu === "contact" ? "rotate-180 text-[#18D2D8]" : ""
                  }`}
                />
              </button>

              {openDesktopMenu === "contact" && (
                <div className="absolute right-0 top-full pt-2 w-64 z-50">
                  <div className="bg-white text-[#001C48] shadow-2xl border border-[#D7E5EE] py-2">
                    <Link
                      href="/contact"
                      className="block px-5 py-2.5 text-sm font-semibold hover:bg-[#F2FBFB] hover:text-[#00337A]"
                    >
                      Contact &amp; Consultation
                    </Link>
                    {offices.map((office) => (
                      <Link
                        key={office.city}
                        href={`/contact?office=${encodeURIComponent(office.city.toLowerCase())}`}
                        className="block px-5 py-2 text-sm text-[#4B5B73] hover:bg-[#F2FBFB] hover:text-[#001C48]"
                      >
                        {office.city} Office
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Search Icon */}
            <Link
              href="/search"
              aria-label="Search website"
              className="ml-2 p-2 text-white/85 hover:text-[#9AF4EE] transition-colors"
            >
              <Search className="w-4 h-4" />
            </Link>
          </nav>

          {/* Mobile & Tablet Controls */}
          <div className="flex lg:hidden items-center gap-2">
            <Link
              href="/search"
              aria-label="Search website"
              className="p-2.5 text-white/90 hover:text-[#9AF4EE]"
            >
              <Search className="w-5 h-5" />
            </Link>
            <button
              type="button"
              onClick={() => setMobileDrawerOpen((prev) => !prev)}
              aria-expanded={mobileDrawerOpen}
              aria-label={mobileDrawerOpen ? "Close navigation menu" : "Open navigation menu"}
              className="p-2.5 text-white hover:text-[#9AF4EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00C2D1]"
            >
              {mobileDrawerOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Full-Width Accordion Drawer matching reference mobile screenshots */}
        {mobileDrawerOpen && (
          <div className="lg:hidden fixed inset-x-0 top-20 bottom-0 z-50 bg-white text-[#001C48] overflow-y-auto border-t border-[#D7E5EE]">
            {/* Locations strip */}
            <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#D6ECEF] text-xs uppercase tracking-[0.14em]">
              <span className="text-[#55637A]">Our Locations:</span>
              <div className="flex items-center gap-2.5">
                {locationTokens.map((loc, idx) => (
                  <React.Fragment key={loc}>
                    {idx > 0 && <span className="text-[#B8CCD9]">|</span>}
                    <Link
                      href={`/contact?office=${encodeURIComponent(loc.toLowerCase())}`}
                      onClick={() => setMobileDrawerOpen(false)}
                      className="text-[#00C2D1] font-semibold"
                    >
                      {loc}
                    </Link>
                  </React.Fragment>
                ))}
              </div>
            </div>

            <nav aria-label="Mobile navigation" className="divide-y divide-[#D6ECEF]">
              {/* About Us Accordion */}
              <div>
                <button
                  type="button"
                  onClick={() => toggleMobileAccordion("about")}
                  aria-expanded={mobileAccordion === "about"}
                  className={`w-full px-6 py-4 flex items-center justify-between text-left text-base font-medium transition-colors ${
                    mobileAccordion === "about" ? "bg-[#F1FBFB] underline underline-offset-4" : ""
                  }`}
                >
                  <span>About Us</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#00C2D1] transition-transform ${
                      mobileAccordion === "about" ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {mobileAccordion === "about" && (
                  <div className="bg-white border-t border-[#E6F3F5] py-2">
                    <Link
                      href="/about"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="block pl-10 pr-6 py-3 text-sm text-[#4B5B73] hover:text-[#001C48]"
                    >
                      Firm Overview
                    </Link>
                    <Link
                      href="/about#story"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="block pl-10 pr-6 py-3 text-sm text-[#4B5B73] hover:text-[#001C48]"
                    >
                      Our Story &amp; Philosophy
                    </Link>
                    <Link
                      href="/about#values"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="block pl-10 pr-6 py-3 text-sm text-[#4B5B73] hover:text-[#001C48]"
                    >
                      Mission, Values &amp; Standards
                    </Link>
                  </div>
                )}
              </div>

              {/* Practice Areas Accordion */}
              <div>
                <button
                  type="button"
                  onClick={() => toggleMobileAccordion("practice")}
                  aria-expanded={mobileAccordion === "practice"}
                  className={`w-full px-6 py-4 flex items-center justify-between text-left text-base font-medium transition-colors ${
                    mobileAccordion === "practice" ? "bg-[#F1FBFB] underline underline-offset-4" : ""
                  }`}
                >
                  <span>Practice Areas</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#00C2D1] transition-transform ${
                      mobileAccordion === "practice" ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {mobileAccordion === "practice" && (
                  <div className="bg-white border-t border-[#E6F3F5] py-2">
                    <Link
                      href="/practice-areas"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="block pl-10 pr-6 py-3 text-sm font-semibold text-[#001C48]"
                    >
                      All Practice Areas
                    </Link>
                    {practiceAreas.map((area) => (
                      <Link
                        key={area.id}
                        href={`/practice-areas/${area.slug}`}
                        onClick={() => setMobileDrawerOpen(false)}
                        className="block pl-10 pr-6 py-3 text-sm text-[#4B5B73] hover:text-[#001C48]"
                      >
                        {area.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Our People */}
              <Link
                href="/people"
                onClick={() => setMobileDrawerOpen(false)}
                className="block px-6 py-4 text-base font-medium hover:bg-[#F1FBFB]"
              >
                Our People
              </Link>

              {/* Insights Accordion */}
              <div>
                <button
                  type="button"
                  onClick={() => toggleMobileAccordion("insights")}
                  aria-expanded={mobileAccordion === "insights"}
                  className={`w-full px-6 py-4 flex items-center justify-between text-left text-base font-medium transition-colors ${
                    mobileAccordion === "insights" ? "bg-[#F1FBFB] underline underline-offset-4" : ""
                  }`}
                >
                  <span>Insights</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#00C2D1] transition-transform ${
                      mobileAccordion === "insights" ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {mobileAccordion === "insights" && (
                  <div className="bg-white border-t border-[#E6F3F5] py-2">
                    <Link
                      href="/insights"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="block pl-10 pr-6 py-3 text-sm font-semibold text-[#001C48]"
                    >
                      All Publications
                    </Link>
                    <Link
                      href="/insights?category=articles"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="block pl-10 pr-6 py-3 text-sm text-[#4B5B73]"
                    >
                      Articles &amp; Analysis
                    </Link>
                    <Link
                      href="/insights?category=legal-updates"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="block pl-10 pr-6 py-3 text-sm text-[#4B5B73]"
                    >
                      Legal Updates
                    </Link>
                    <Link
                      href="/insights?category=firm-news"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="block pl-10 pr-6 py-3 text-sm text-[#4B5B73]"
                    >
                      Firm News
                    </Link>
                    <Link
                      href="/insights?type=VIDEO_INSIGHT"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="block pl-10 pr-6 py-3 text-sm text-[#4B5B73]"
                    >
                      Insight Videos
                    </Link>
                  </div>
                )}
              </div>

              {/* Contact Accordion */}
              <div>
                <button
                  type="button"
                  onClick={() => toggleMobileAccordion("contact")}
                  aria-expanded={mobileAccordion === "contact"}
                  className={`w-full px-6 py-4 flex items-center justify-between text-left text-base font-medium transition-colors ${
                    mobileAccordion === "contact" ? "bg-[#F1FBFB] underline underline-offset-4" : ""
                  }`}
                >
                  <span>Contact</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#00C2D1] transition-transform ${
                      mobileAccordion === "contact" ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {mobileAccordion === "contact" && (
                  <div className="bg-white border-t border-[#E6F3F5] py-2">
                    <Link
                      href="/contact"
                      onClick={() => setMobileDrawerOpen(false)}
                      className="block pl-10 pr-6 py-3 text-sm font-semibold text-[#001C48]"
                    >
                      Consultation &amp; Enquiries
                    </Link>
                    {offices.map((office) => (
                      <Link
                        key={office.city}
                        href={`/contact?office=${encodeURIComponent(office.city.toLowerCase())}`}
                        onClick={() => setMobileDrawerOpen(false)}
                        className="block pl-10 pr-6 py-3 text-sm text-[#4B5B73]"
                      >
                        {office.city} Office
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </nav>

            <div className="p-6 space-y-3 bg-[#F7FAFC] border-t border-[#D6ECEF]">
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  setNewsletterOpen(true);
                }}
                className="w-full py-3 px-5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold flex items-center justify-between"
              >
                <span>Join our mailing list</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </header>

      <NewsletterModal
        open={newsletterOpen}
        onClose={() => setNewsletterOpen(false)}
        practiceAreaNames={practiceAreas.map((p) => p.name)}
        locationsLabel={locationsLabel}
      />
    </>
  );
}
