import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PRODUCTS } from "@/lib/catalog";
import { LOCALES, type Locale } from "@/lib/i18n";
import { parse, path, publicRoutes, type Route } from "@/lib/routes";
import { INDEX, jsonLd, meta, SITE, url } from "@/lib/seo";

type Props = { params: Promise<{ locale: string; path?: string[] }> };
const get = async ({ params }: Props) => { const { locale, path: p = [] } = await params; const ok = (LOCALES as readonly string[]).includes(locale); return { l: (ok ? locale : "nl") as Locale, r: ok ? parse(p, locale as Locale) : ({ k: "404" } as Route) }; };
export const generateStaticParams = ({ params }: { params: { locale: string } }) => {
  const l = params.locale as Locale, extra: Route[] = [{ k: "page", id: "checkout" }, { k: "page", id: "mine" }, ...PRODUCTS.flatMap((p) => p.variants.map((v) => ({ k: "product" as const, id: p.id, v: v.id })))];
  return [...publicRoutes(), ...extra].map((r) => ({ path: path(r, l) }));
};
export async function generateMetadata(p: Props): Promise<Metadata> {
  const { l, r } = await get(p), m = meta(r, l), priv = r.k === "order" || r.k === "sheet" || r.k === "404" || (r.k === "page" && (r.id === "checkout" || r.id === "mine"));
  const canon: Route = r.k === "product" ? { k: "product", id: r.id } : r;
  return { metadataBase: new URL(SITE), title: m.title, description: m.description, robots: INDEX && !priv ? undefined : { index: false, follow: !priv },
    alternates: priv ? undefined : { canonical: url(canon, l), languages: { nl: url(canon, "nl"), en: url(canon, "en"), "x-default": url(canon, "nl") } },
    openGraph: { title: m.title, description: m.description, url: url(canon, l), siteName: "IIBXNG", locale: l === "nl" ? "nl_NL" : "en_GB", type: "website", images: [`/img/${m.image}.webp`] }, twitter: { card: "summary_large_image" } };
}
export default async function Page(p: Props) {
  const { l, r } = await get(p);
  if (r.k === "404") notFound();
  return <>{jsonLd(r, l).map((x, i) => <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(x).replace(/</g, "\\u003c") }} />)}</>;
}
