import "server-only";
import { notFound } from "next/navigation";
import { lng } from "next/root-params";
import { createServerI18next } from "next-i18next/server";
import { i18nConfig, isLanguage, type Language } from "./config";

/**
 * `getT` reads the language from the `[lng]` root param, so pages that use it
 * can still be prerendered. In Server Actions, where root params are not
 * available, it uses the header set by `src/proxy.ts`.
 */
export const { getT, getResources, generateI18nStaticParams } =
  createServerI18next({
    ...i18nConfig,
    resourceLoader: (language, namespace) =>
      import(`./locales/${language}/${namespace}.json`),
  });

/** The language of the current page. For Server Components only. */
export async function getLanguage(): Promise<Language> {
  const language = await lng();
  if (!isLanguage(language)) notFound();
  return language;
}
