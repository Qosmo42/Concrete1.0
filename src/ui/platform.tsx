"use client";
import { createContext, useContext, type AnchorHTMLAttributes, type ComponentType, type ReactNode } from "react";
import { UI, type Locale } from "@/lib/i18n";
import { path, type Route } from "@/lib/routes";
/** Alles wat per omgeving verschilt (Next.js of de losse demo) loopt via dit contract. */
export type Platform = {
  locale: Locale; route: Route; href: (p: string[], l: Locale) => string; go: (p: string[], l: Locale) => void; asset: (p: string) => string;
  Link: ComponentType<AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;
  shareUrl: ((code: string) => string) | null; initialCode?: () => string | null; save: ((name: string, b: Blob) => Promise<void>) | null; canPrint: boolean;
};
const Ctx = createContext<Platform | null>(null);
export const PlatformProvider = ({ value, children }: { value: Platform; children: ReactNode }) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;
export const usePlatform = () => useContext(Ctx)!;
export const useT = () => { const { locale } = usePlatform(); return { l: locale, t: UI[locale], nl: locale === "nl" }; };
export function To({ r, ...p }: { r: Route } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const { Link, href, locale } = usePlatform();
  return <Link {...p} href={href(path(r, locale), locale)} />;
}
export const useGo = () => { const p = usePlatform(); return (r: Route) => p.go(path(r, p.locale), p.locale); };
export function Img({ name, alt, eager, className }: { name: string; alt: string; eager?: boolean; className?: string }) {
  const { asset } = usePlatform();
  // Formaten staan al als WebP klaar; next/image kan worden ingeschakeld zodra de originele foto's er zijn.
  return <img className={className} src={asset(`img/${name}.webp`)} alt={alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />; // eslint-disable-line @next/next/no-img-element
}
