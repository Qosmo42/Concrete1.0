import { createProxy } from "next-i18next/proxy";
import { i18nConfig } from "@/i18n/config";

/** Redirects URLs without a language (`/contact`) to the visitor's one (`/it/contact`). */
export const proxy = createProxy(i18nConfig);

export const config = {
  // Skip API routes, Next.js internals and files (sitemap.xml, favicon.ico, ...).
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
