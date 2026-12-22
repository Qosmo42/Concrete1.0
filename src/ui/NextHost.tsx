"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LOCALES, type Locale } from "@/lib/i18n";
import { parse } from "@/lib/routes";
import { App } from "./App";
/** Staat in de layout, zodat winkelwagen en keuzes blijven staan bij het navigeren. */
export function NextHost() {
  const router = useRouter(), [, loc, ...parts] = usePathname().replace(/\/$/, "").split("/").map(decodeURIComponent), ok = (LOCALES as readonly string[]).includes(loc);
  const locale = (ok ? loc : "nl") as Locale, href = (p: string[], l: Locale) => "/" + [l, ...p].join("/");
  return <App platform={{
    locale, route: ok ? parse(parts, locale) : { k: "404" }, href, Link, go: (p, l) => router.push(href(p, l), { scroll: false }), asset: (p) => "/" + p, canPrint: true,
    initialCode: () => new URLSearchParams(location.search).get("d"), shareUrl: (c) => `${location.origin}${location.pathname}?d=${c}`,
    save: async (name, b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  }} />;
}
