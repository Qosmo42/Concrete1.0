import type { Route } from "next";
import { getLocalizedPath } from "next-i18next";
import { i18nConfig, type Language } from "@/i18n/config";

/** Every page of the site, without the language prefix. */
export const routes = {
  home: "/",
  contact: "/contact",
  dashboard: "/dashboard",
  tasks: "/dashboard/tasks",
} as const;

export type AppPath = (typeof routes)[keyof typeof routes];

/** Pages listed in the sitemap. */
export const publicPaths: AppPath[] = [routes.home, routes.contact];

/** `localizePath("/contact", "it")` returns `/it/contact`. */
export function localizePath(path: AppPath, lng: Language) {
  return getLocalizedPath(path, lng, i18nConfig) as Route;
}
