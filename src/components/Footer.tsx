import React from "react";
import Link from "next/link";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { CATEGORIES, SITE_CONFIG, SOLUTIONS } from "@/data/site";
import { buildGeneralWhatsAppUrl } from "@/lib/whatsapp";

export function Footer() {
  return (
    <footer className="border-t border-[var(--border-dark)] bg-[var(--bg-abyss)] text-[var(--ink-on-dark)]">
      <div className="mx-auto max-w-[1320px] px-6 py-20 lg:px-12 lg:py-24">
        <div className="grid grid-cols-1 gap-12 sm:grid-cols-2 lg:grid-cols-12 lg:gap-10">
          {/* Col 1: Brand Identity */}
          <div className="lg:col-span-4">
            <Link href="/" aria-label="Tech Tears Ltd. Home">
              <BrandLogo variant="dark" className="h-12 w-auto" />
            </Link>
            <p className="mt-6 max-w-xs text-sm leading-relaxed text-[var(--ink-on-dark-muted)]">
              Authorized supplier of enterprise computing, printing, networking,
              surveillance, and power hardware across Ghana.
            </p>
            <div className="mt-7">
              <a
                href={buildGeneralWhatsAppUrl("General Sales Inquiry")}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-xs tracking-[0.06em] text-white uppercase transition-colors hover:border-[var(--accent-glacier)] hover:text-[var(--accent-glacier)]"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp Sales Desk</span>
              </a>
            </div>
          </div>

          {/* Col 2: Catalog */}
          <div className="lg:col-span-2">
            <h4 className="font-display text-sm tracking-[0.12em] text-white uppercase">
              Catalog
            </h4>
            <ul className="mt-5 space-y-3 text-sm text-[var(--ink-on-dark-muted)]">
              <li>
                <Link href="/shop" className="transition-colors hover:text-white">
                  All Hardware
                </Link>
              </li>
              {CATEGORIES.slice(0, 6).map((cat) => (
                <li key={cat.id}>
                  <Link
                    href={`/shop?category=${cat.id}`}
                    className="transition-colors hover:text-white"
                  >
                    {cat.shortLabel}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3: Solutions */}
          <div className="lg:col-span-3">
            <h4 className="font-display text-sm tracking-[0.12em] text-white uppercase">
              Solutions
            </h4>
            <ul className="mt-5 space-y-3 text-sm text-[var(--ink-on-dark-muted)]">
              {SOLUTIONS.map((sol) => (
                <li key={sol.number}>
                  <Link
                    href={`/shop?category=${sol.category}`}
                    className="transition-colors hover:text-white"
                  >
                    {sol.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 4: Contact & Hours */}
          <div className="lg:col-span-3">
            <h4 className="font-display text-sm tracking-[0.12em] text-white uppercase">
              Contact & Hours
            </h4>
            <ul className="mt-5 space-y-3.5 text-sm text-[var(--ink-on-dark-muted)]">
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-glacier)]" />
                <span>{SITE_CONFIG.address}</span>
              </li>
              <li>
                <a
                  href={SITE_CONFIG.phoneHref}
                  className="flex items-center gap-2.5 transition-colors hover:text-white tabular-nums"
                >
                  <Phone className="h-4 w-4 shrink-0 text-[var(--accent-glacier)]" />
                  <span>{SITE_CONFIG.phoneDisplay}</span>
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${SITE_CONFIG.email}`}
                  className="flex items-center gap-2.5 transition-colors hover:text-white"
                >
                  <Mail className="h-4 w-4 shrink-0 text-[var(--accent-glacier)]" />
                  <span>{SITE_CONFIG.email}</span>
                </a>
              </li>
            </ul>

            <div className="mt-6 border-t border-[var(--border-dark)] pt-5 text-xs leading-relaxed text-[var(--ink-on-dark-muted)]">
              <p>{SITE_CONFIG.hours.weekdays}</p>
              <p className="mt-1">{SITE_CONFIG.hours.saturday}</p>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Hairline */}
        <div className="mt-16 flex flex-col items-start justify-between gap-4 border-t border-[var(--border-dark)] pt-8 text-xs text-[var(--ink-on-dark-muted)] sm:flex-row sm:items-center">
          <p>© 2026 {SITE_CONFIG.name} All rights reserved.</p>
          <p className="tracking-[0.04em]">Direct Inquiry & Corporate Hardware Supply</p>
        </div>
      </div>
    </footer>
  );
}
