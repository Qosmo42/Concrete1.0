import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/i18n";
import { publicRoutes } from "@/lib/routes";
import { url } from "@/lib/seo";
export default function sitemap(): MetadataRoute.Sitemap {
  return publicRoutes().flatMap((r) => LOCALES.map((l) => ({ url: url(r, l), alternates: { languages: { nl: url(r, "nl"), en: url(r, "en") } } })));
}
