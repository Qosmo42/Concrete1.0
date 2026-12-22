import type { MetadataRoute } from "next";
import { env } from "@/config/env";
import { localizePath, publicPaths, type AppPath } from "@/config/routes";
import { languages, type Language } from "@/i18n/config";

function absoluteUrl(path: AppPath, lng: Language) {
  return new URL(localizePath(path, lng), env.NEXT_PUBLIC_SITE_URL).href;
}

export default function sitemap(): MetadataRoute.Sitemap {
  return publicPaths.flatMap((path) =>
    languages.map((lng) => ({
      url: absoluteUrl(path, lng),
      alternates: {
        languages: Object.fromEntries(
          languages.map((language) => [language, absoluteUrl(path, language)]),
        ),
      },
    })),
  );
}
