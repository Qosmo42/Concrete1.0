import { useEffect, useRef, useState } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import { ChevronDown, Globe, Menu, User, X } from "lucide-react";
import type { CurrencyCode } from "../utils/booking";

interface NavbarProps {
  solid: boolean;
  user: FirebaseUser | null;
  currency: CurrencyCode;
  onCurrencyChange: (currency: CurrencyCode) => void;
  onGoHome: () => void;
  onScrollToStays: () => void;
  onJumpToSlide: (slideIndex: number) => void;
  onOpenPanel: (panel: "contact" | "host" | "account") => void;
  onOpenAuth: () => void;
  bookingsCount: number;
  favoritesCount: number;
}

export default function Navbar({
  solid,
  user,
  currency,
  onCurrencyChange,
  onGoHome,
  onScrollToStays,
  onJumpToSlide,
  onOpenPanel,
  onOpenAuth,
  bookingsCount,
  favoritesCount,
}: NavbarProps) {
  const [visitorsOpen, setVisitorsOpen] = useState(false);
  const [regionOpen, setRegionOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [locale, setLocale] = useState<"EN" | "HI" | "TH">("EN");
  const visitorsRef = useRef<HTMLDivElement>(null);
  const regionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (visitorsRef.current && !visitorsRef.current.contains(e.target as Node)) {
        setVisitorsOpen(false);
      }
      if (regionRef.current && !regionRef.current.contains(e.target as Node)) {
        setRegionOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const textColor = solid ? "var(--ink)" : "rgba(255, 255, 255, 0.92)";
  const borderColor = solid ? "rgba(29, 26, 28, 0.08)" : "rgba(255, 255, 255, 0.28)";
  const bgColor = solid ? "rgba(247, 217, 198, 0.86)" : "transparent";
  const dividerColor = solid ? "rgba(29, 26, 28, 0.28)" : "rgba(255, 255, 255, 0.45)";

  return (
    <>
      <header
        className="fixed top-0 left-0 right-0 h-[74px] flex items-center justify-between"
        style={{
          zIndex: 80,
          paddingInline: "clamp(20px, 9.5vw, 170px)",
          backgroundColor: bgColor,
          color: textColor,
          borderBottom: `1px solid ${borderColor}`,
          backdropFilter: solid ? "blur(14px)" : "none",
          WebkitBackdropFilter: solid ? "blur(14px)" : "none",
          transition:
            "background-color 0.5s var(--ease), color 0.5s var(--ease), border-color 0.5s var(--ease), backdrop-filter 0.5s var(--ease)",
        }}
      >
        {/* Left: Logo + Divider + Visitors */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onGoHome}
            className="font-ui font-light text-[22px] sm:text-[26px] tracking-[-0.015em] whitespace-nowrap shrink-0 hover:opacity-80 transition-opacity"
            aria-label="Modern Travel home"
          >
            Modern Travel
          </button>

          <span
            aria-hidden="true"
            className="hidden sm:block w-px h-[42px] mx-[28px] shrink-0"
            style={{ backgroundColor: dividerColor, transition: "background-color 0.5s var(--ease)" }}
          />

          <div ref={visitorsRef} className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setVisitorsOpen((prev) => !prev)}
              aria-expanded={visitorsOpen}
              className="flex items-center gap-1.5 text-[12.5px] font-medium whitespace-nowrap shrink-0 hover:opacity-80 transition-opacity"
            >
              <span>Visitors</span>
              <ChevronDown
                size={13}
                strokeWidth={1.6}
                className={`transition-transform duration-200 ${visitorsOpen ? "rotate-180" : ""}`}
              />
            </button>

            {visitorsOpen && (
              <div
                className="popover-drop absolute left-0 top-full mt-4 w-[210px] rounded-2xl bg-white/95 backdrop-blur-md p-2 text-[var(--ink)]"
                style={{ boxShadow: "0 18px 50px rgba(90, 50, 40, 0.18)" }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setVisitorsOpen(false);
                    onScrollToStays();
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-[13.5px] hover:bg-[#fbe7da] transition-colors flex items-center justify-between"
                >
                  <span>Browse Stays</span>
                  <span className="text-[11.5px] text-[var(--ink-light)]">8</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVisitorsOpen(false);
                    onJumpToSlide(2);
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-[13.5px] hover:bg-[#fbe7da] transition-colors"
                >
                  Bangkok Highlights
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVisitorsOpen(false);
                    onOpenPanel("account");
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-[13.5px] hover:bg-[#fbe7da] transition-colors flex items-center justify-between"
                >
                  <span>Saved &amp; Trips</span>
                  <span className="text-[11.5px] text-[var(--ink-light)] tabular-nums">
                    {favoritesCount + bookingsCount}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Center: Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-[44px] text-[14.5px] font-medium"
        >
          <button type="button" onClick={onScrollToStays} className="nav-wipe-link">
            Apartments
          </button>
          <button type="button" onClick={() => onJumpToSlide(2)} className="nav-wipe-link">
            Where to go
          </button>
          <button type="button" onClick={() => onOpenPanel("contact")} className="nav-wipe-link">
            Contact Us
          </button>
        </nav>

        {/* Right: Become a host + Globe + Pill */}
        <div className="flex items-center gap-4 sm:gap-5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenPanel("host")}
            className="hidden md:inline-flex text-[14px] font-medium whitespace-nowrap shrink-0 hover:opacity-80 transition-opacity"
          >
            Become a host
          </button>

          <div ref={regionRef} className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setRegionOpen((prev) => !prev)}
              aria-expanded={regionOpen}
              aria-label={`Currency and language (${currency}, ${locale})`}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium hover:opacity-80 transition-opacity shrink-0"
            >
              <Globe size={17} strokeWidth={1.45} />
              <span>{currency === "INR" ? "₹ INR" : "$ USD"}</span>
            </button>

            {regionOpen && (
              <div
                className="popover-drop absolute right-0 top-full mt-4 w-[220px] rounded-2xl bg-white/95 backdrop-blur-md p-3 text-[var(--ink)]"
                style={{ boxShadow: "0 18px 50px rgba(90, 50, 40, 0.18)" }}
              >
                <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-light)] px-1 mb-2">
                  Currency
                </p>
                <div className="grid grid-cols-2 gap-1.5 mb-3">
                  {(["INR", "USD"] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        onCurrencyChange(code);
                        setRegionOpen(false);
                      }}
                      className={`py-2 px-2 rounded-xl text-[13px] font-medium transition-colors ${
                        currency === code
                          ? "bg-[var(--ink)] text-white"
                          : "bg-[#f6eee9] text-[var(--ink)] hover:bg-[#f7d9c6]"
                      }`}
                    >
                      {code === "INR" ? "₹ INR" : "$ USD"}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-light)] px-1 mb-2">
                  Language
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {(["EN", "HI", "TH"] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => {
                        setLocale(lang);
                        setRegionOpen(false);
                      }}
                      className={`py-1.5 rounded-lg text-[12px] font-medium transition-colors ${
                        locale === lang
                          ? "bg-[var(--ink)] text-white"
                          : "bg-[#f6eee9] text-[var(--ink)] hover:bg-[#f7d9c6]"
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 1024) {
                setMobileMenuOpen((prev) => !prev);
              } else if (user) {
                onOpenPanel("account");
              } else {
                onOpenAuth();
              }
            }}
            aria-label={
              user
                ? `Account menu for ${user.displayName || user.email || "user"}`
                : "Sign in to Modern Travel"
            }
            className="inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-[9px] hover:opacity-85 transition-opacity shrink-0"
            style={{
              border: `1.5px solid ${solid ? "rgba(29, 26, 28, 0.72)" : "rgba(255, 255, 255, 0.85)"}`,
              transition: "border-color 0.5s var(--ease)",
            }}
          >
            <Menu size={16} strokeWidth={1.6} />
            {user ? (
              <span className="flex items-center gap-1.5 pr-0.5">
                <span className="hidden xl:inline text-[12.5px] font-medium max-w-[96px] truncate">
                  {user.displayName?.split(" ")[0] || "Account"}
                </span>
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || "Profile"}
                    referrerPolicy="no-referrer"
                    className="w-[22px] h-[22px] rounded-full object-cover"
                  />
                ) : (
                  <span
                    className="w-[22px] h-[22px] rounded-full flex items-center justify-center text-[10px] font-semibold"
                    style={{
                      backgroundColor: solid ? "var(--ink)" : "rgba(255, 255, 255, 0.92)",
                      color: solid ? "#fdf0e7" : "#443a40",
                    }}
                  >
                    {(user.displayName || user.email || "U")[0].toUpperCase()}
                  </span>
                )}
              </span>
            ) : (
              <span className="flex items-center gap-1.5 pr-0.5">
                <span className="hidden sm:inline text-[12.5px] font-medium whitespace-nowrap">
                  Sign in
                </span>
                <span
                  className="w-[22px] h-[22px] rounded-full flex items-center justify-center"
                  style={{
                    backgroundColor: solid ? "var(--ink)" : "rgba(255, 255, 255, 0.92)",
                    color: solid ? "#fdf0e7" : "#443a40",
                    transition: "background-color 0.5s var(--ease), color 0.5s var(--ease)",
                  }}
                >
                  <User size={13} strokeWidth={2} />
                </span>
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 lg:hidden flex flex-col bg-[#f7d9c6]/95 backdrop-blur-xl text-[var(--ink)] pt-[94px] px-6 pb-8 popover-drop"
          style={{ zIndex: 75 }}
        >
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="absolute top-5 right-5 w-10 h-10 rounded-full bg-white/70 flex items-center justify-center"
          >
            <X size={20} />
          </button>
          <nav className="flex flex-col gap-5 text-[24px] font-display">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onScrollToStays();
              }}
              className="text-left py-2 border-b border-[var(--ink)]/10"
            >
              Apartments
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onJumpToSlide(2);
              }}
              className="text-left py-2 border-b border-[var(--ink)]/10"
            >
              Where to go
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenPanel("contact");
              }}
              className="text-left py-2 border-b border-[var(--ink)]/10"
            >
              Contact Us
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenPanel("host");
              }}
              className="text-left py-2 border-b border-[var(--ink)]/10"
            >
              Become a host
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenPanel("account");
              }}
              className="text-left py-2 border-b border-[var(--ink)]/10"
            >
              Saved &amp; Trips ({favoritesCount + bookingsCount})
            </button>
            <div className="pt-2 flex items-center justify-between text-[15px] font-ui">
              <span className="text-[var(--ink-muted)]">Currency</span>
              <div className="flex gap-2">
                {(["INR", "USD"] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onCurrencyChange(code)}
                    className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium ${
                      currency === code ? "bg-[var(--ink)] text-white" : "bg-white/70 text-[var(--ink)]"
                    }`}
                  >
                    {code === "INR" ? "₹ INR" : "$ USD"}
                  </button>
                ))}
              </div>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
