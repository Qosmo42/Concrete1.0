import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { site, whatsappUrl } from "@/data/site";
import { services } from "@/data/services";
import { Logo } from "./Navbar";
import { FacebookIcon, LinkedInIcon, WhatsAppIcon, YouTubeIcon } from "./BrandIcons";

const quickLinks = [
  { label: "Home", href: "/" },
  { label: "About Us", href: "/about" },
  { label: "Services", href: "/services" },
  { label: "Portfolio", href: "/portfolio" },
  { label: "Design & Consultation", href: "/design" },
  { label: "Make an Inquiry", href: "/inquiry" },
  { label: "Contact Us", href: "/contact" },
];

const socialIcons = { Facebook: FacebookIcon, LinkedIn: LinkedInIcon, YouTube: YouTubeIcon } as const;

// TODO: set the real Kynasoft website URL
const KYNASOFT_URL = "#";

export function Footer() {
  const c = site.contact;
  const linkCls = "text-white/75 transition-colors hover:text-accent";
  return (
    <footer className="bg-navy text-white">
      <div className="container-x grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Link href="/" aria-label="Home">
            <Logo light />
          </Link>
          <p className="mt-5 text-sm leading-relaxed text-white/75">{site.description}</p>
          <div className="mt-5 flex gap-3">
            {site.social.map((s) => {
              const Ico = socialIcons[s.label as keyof typeof socialIcons];
              return (
                <a
                  key={s.label}
                  href={s.href}
                  aria-label={s.label}
                  className="grid h-10 w-10 place-items-center rounded-full bg-white/10 transition-colors hover:bg-accent hover:text-navy"
                >
                  <Ico className="h-4 w-4" />
                </a>
              );
            })}
          </div>
        </div>

        <div>
          <h3 className="mb-4 text-sm font-bold uppercase tracking-[0.14em] text-accent!">Quick Links</h3>
          <ul className="space-y-2.5 text-sm">
            {quickLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={linkCls}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="mb-4 text-sm font-bold uppercase tracking-[0.14em] text-accent!">Our Services</h3>
          <ul className="space-y-2.5 text-sm">
            {services.map((s) => (
              <li key={s.slug}>
                <Link href={`/services/${s.slug}`} className={linkCls}>
                  {s.title.replace("&", "and")}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/design" className={linkCls}>
                Design and Plan Drawing
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="mb-4 text-sm font-bold uppercase tracking-[0.14em] text-accent!">Contact Information</h3>
          <ul className="space-y-3 text-sm">
            <li className="flex gap-3">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
              <a href={c.phoneHref} className={linkCls}>
                {c.phoneDisplay}
              </a>
            </li>
            <li className="flex gap-3">
              <WhatsAppIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer" className={linkCls}>
                {c.whatsappDisplay} (WhatsApp)
              </a>
            </li>
            <li className="flex gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
              <a href={`mailto:${c.email}`} className={linkCls}>
                {c.email}
              </a>
            </li>
            <li className="flex gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
              <span className="text-white/75">{c.city}</span>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="container-x flex flex-col items-center justify-between gap-2 py-5 text-center text-sm text-white/70 sm:flex-row sm:text-left">
          <p>
            © {site.year} {site.name}. All Rights Reserved.
          </p>
          <p className="font-medium text-accent">{site.footerTagline}</p>
        </div>
      </div>
      <div className="border-t border-white/10 bg-black/15">
        <p className="container-x py-3 text-center text-xs text-white/60">
          Designed &amp; crafted by{" "}
          <a
            href={KYNASOFT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-white/85 transition-colors hover:text-accent"
          >
            Kynasoft
          </a>
        </p>
      </div>
    </footer>
  );
}
