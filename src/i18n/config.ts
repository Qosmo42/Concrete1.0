import { defineConfig } from "next-i18next";

export const languages = ["en", "it"] as const;
export type Language = (typeof languages)[number];

export const defaultLanguage: Language = "en";
export const defaultNS = "common";

export function isLanguage(value: string): value is Language {
  return (languages as readonly string[]).includes(value);
}

/** Shared by the proxy, the server and the client. Keep it free of server-only imports. */
export const i18nConfig = defineConfig({
  supportedLngs: [...languages],
  fallbackLng: defaultLanguage,
  defaultNS,
  ns: [defaultNS],
});
