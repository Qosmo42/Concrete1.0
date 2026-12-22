import "i18next";
import type common from "./locales/en/common.json";
import type contact from "./locales/en/contact.json";
import type dashboard from "./locales/en/dashboard.json";
import type home from "./locales/en/home.json";

/**
 * Type-checks translation keys against the English files. Not a `.d.ts` file,
 * because `skipLibCheck` would hide a missing import.
 */
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: {
      common: typeof common;
      contact: typeof contact;
      dashboard: typeof dashboard;
      home: typeof home;
    };
  }
}
