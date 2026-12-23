import React from "react";
import Link from "next/link";
import {
  LinkedInIcon,
  InstagramIcon,
  XTwitterIcon,
  YouTubeIcon,
} from "@/components/ui/SocialIcons";
import {
  CrescentLogo,
  EditorialEyebrow,
  IsometricCubePattern,
} from "@/components/ui/GeometricMotifs";

export function SiteFooter({
  firmName,
  locationsLabel,
  primaryAddress,
  primaryPhone,
  primaryEmail,
  footerNotice,
  socialLinks,
  practiceAreas,
}) {
  const year = new Date().getFullYear();

  const socialItems = [
    { label: "LinkedIn", href: socialLinks.linkedin || "https://www.linkedin.com", icon: LinkedInIcon },
    { label: "Instagram", href: socialLinks.instagram || "https://www.instagram.com", icon: InstagramIcon },
    { label: "X", href: socialLinks.twitter || "https://x.com", icon: XTwitterIcon },
    { label: "YouTube", href: socialLinks.youtube || "https://www.youtube.com", icon: YouTubeIcon },
  ];

  return (
    <footer className="relative bg-[#001C48] text-white overflow-hidden">
      <div className="max-w-7xl mx-auto px-6 xl:px-8 pt-16 pb-12">
        <div className="mb-12 pb-8 border-b border-white/10 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <CrescentLogo theme="light" locationsLabel={locationsLabel} />
          <div className="text-sm text-white/75 space-y-1 md:text-right">
            <p>{primaryAddress}</p>
            <p>
              <a href={`tel:${primaryPhone.replace(/\s+/g, "")}`} className="hover:text-[#9AF4EE]">
                {primaryPhone}
              </a>{" "}
              <span className="mx-2 text-white/30">|</span>{" "}
              <a href={`mailto:${primaryEmail}`} className="hover:text-[#9AF4EE]">
                {primaryEmail}
              </a>
            </p>
          </div>
        </div>

        {/* 3-Column Reference Footer Layout */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
          {/* Column 1: Practice Areas */}
          <div>
            <EditorialEyebrow label="Practice Areas" tone="light" />
            <ul className="mt-6 space-y-3 text-sm text-white/90">
              {practiceAreas.map((area) => (
                <li key={area.id}>
                  <Link
                    href={`/practice-areas/${area.slug}`}
                    className="hover:text-[#9AF4EE] transition-colors"
                  >
                    {area.name}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href="/practice-areas"
                  className="text-[#18D2D8] hover:text-[#9AF4EE] font-medium transition-colors"
                >
                  View all practice areas
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 2: Resources */}
          <div>
            <EditorialEyebrow label="Resources" tone="light" />
            <ul className="mt-6 space-y-3 text-sm text-white/90">
              <li>
                <Link href="/about" className="hover:text-[#9AF4EE] transition-colors">
                  About the Firm
                </Link>
              </li>
              <li>
                <Link href="/people" className="hover:text-[#9AF4EE] transition-colors">
                  Our People
                </Link>
              </li>
              <li>
                <Link href="/insights" className="hover:text-[#9AF4EE] transition-colors">
                  Insights &amp; Knowledge Centre
                </Link>
              </li>
              <li>
                <Link href="/insights?category=firm-news" className="hover:text-[#9AF4EE] transition-colors">
                  Firm News &amp; Updates
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-[#9AF4EE] transition-colors">
                  Contact &amp; Consultation
                </Link>
              </li>
              <li>
                <Link href="/search" className="hover:text-[#9AF4EE] transition-colors">
                  Search Website
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Social */}
          <div>
            <EditorialEyebrow label="Social" tone="light" />
            <div className="mt-6 flex flex-wrap items-center gap-3.5">
              {socialItems.map(({ label, href, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="w-11 h-11 bg-[#9AF4EE] text-[#001C48] flex items-center justify-center hover:bg-[#7CEBE4] transition-colors"
                >
                  <Icon className="w-5 h-5" />
                </a>
              ))}
            </div>
            <p className="mt-6 text-xs leading-relaxed text-white/65 max-w-xs">
              {footerNotice}
            </p>
          </div>
        </div>

        {/* Bottom Legal Links & Copyright */}
        <div className="mt-14 pt-6 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-white/75 relative z-10">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/privacy-policy" className="hover:text-[#9AF4EE] transition-colors">
                Privacy Policy
              </Link>
              <span className="text-white/30">|</span>
              <Link href="/terms-of-use" className="hover:text-[#9AF4EE] transition-colors">
                Terms of Use
              </Link>
              <span className="text-white/30">|</span>
              {/* <Link href="/admin" className="text-white/50 hover:text-[#9AF4EE] transition-colors">
                Administrator Portal
              </Link> */}
            </div>
            <p className="text-white/55">
              &copy; {year} {firmName} All rights reserved.
            </p>
          </div>
        </div>
      </div>

      {/* Bottom-Right Geometric Isometric Accent matching footer screenshot */}
      <div className="hidden md:block absolute bottom-0 right-0 pointer-events-none">
        <IsometricCubePattern variant="footer" />
      </div>
    </footer>
  );
}
