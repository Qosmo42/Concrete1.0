import Link from "next/link";
import type { ReactNode } from "react";
import { nav, projects, studio } from "@/lib/data";
import Logo from "./Logo";
import Arrow from "./Arrow";

export default function Footer() {
  return (
    <footer className="relative mt-32 overflow-hidden bg-ink text-sand">
      <div className="container-x pt-24">
        <div className="flex flex-col items-start justify-between gap-10 border-b border-sand/10 pb-16 md:flex-row md:items-end">
          <h2 className="display max-w-2xl text-5xl md:text-7xl">
            Have a space <span className="accent">in mind?</span>
          </h2>
          <Link href="/contact" className="btn btn-clay">
            Start a conversation <Arrow />
          </Link>
        </div>

        <div className="grid gap-12 py-16 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <Logo className="!items-start" />
            <p className="mt-6 max-w-xs text-sm leading-relaxed text-sand/60">
              An interior design studio creating calm, characterful homes and
              hospitality spaces. {studio.tagline}
            </p>
          </div>

          <FooterCol title="Explore">
            {nav.slice(1).map((n) => (
              <FooterLink key={n.href} href={n.href}>
                {n.label}
              </FooterLink>
            ))}
          </FooterCol>

          <FooterCol title="Recent work">
            {projects.slice(0, 4).map((p) => (
              <FooterLink key={p.slug} href={`/projects/${p.slug}`}>
                {p.title}
              </FooterLink>
            ))}
          </FooterCol>

          <FooterCol title="Visit">
            {studio.address.map((line) => (
              <li key={line} className="text-sand/60">
                {line}
              </li>
            ))}
            <li className="pt-3">
              <a href={`mailto:${studio.email}`} className="link-underline">
                {studio.email}
              </a>
            </li>
            <li>{studio.phone}</li>
          </FooterCol>
        </div>
      </div>

      {/* Oversized wordmark */}
      <div aria-hidden className="pointer-events-none select-none px-4">
        <p className="display -mb-[0.18em] text-center text-[26vw] leading-none text-sand/[0.06]">
          S<span className="italic">o</span>rel
        </p>
      </div>

      <div className="border-t border-sand/10">
        <div className="container-x flex flex-col justify-between gap-3 py-6 text-xs text-sand/50 sm:flex-row">
          <p>© {new Date().getFullYear()} Maison Sorel Interiors. All rights reserved.</p>
          <div className="flex gap-6">
            <a href={studio.instagram} className="hover:text-sand">
              Instagram
            </a>
            <a href={studio.pinterest} className="hover:text-sand">
              Pinterest
            </a>
            <Link href="/contact" className="hover:text-sand">
              Enquiries
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="eyebrow mb-5 text-clay">{title}</p>
      <ul className="space-y-2.5 text-sm">{children}</ul>
    </div>
  );
}

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <Link href={href} className="link-underline text-sand/80 hover:text-sand">
        {children}
      </Link>
    </li>
  );
}
