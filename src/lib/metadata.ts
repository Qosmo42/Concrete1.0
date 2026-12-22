import type { Metadata } from "next";
import { localizePath, type AppPath } from "@/config/routes";
import { siteConfig } from "@/config/site";
import { defaultLanguage, languages, type Language } from "@/i18n/config";

/** Title, description, canonical URL, hreflang links and Open Graph tags of a page. */
export function createPageMetadata({
  path,
  lng,
  title,
  description,
}: {
  path: AppPath;
  lng: Language;
  title: string;
  description: string;
}): Metadata {
  const url = localizePath(path, lng);

  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: {
        ...Object.fromEntries(
          languages.map((language) => [language, localizePath(path, language)]),
        ),
        "x-default": localizePath(path, defaultLanguage),
      },
    },
    openGraph: {
      type: "website",
      siteName: siteConfig.name,
      locale: lng,
      url,
      title,
      description,
    },
  };
}
