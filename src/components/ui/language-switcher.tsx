"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import Button from "@mui/material/Button";
import { getInternalPath, getLocalizedPath } from "next-i18next";
import { useT } from "next-i18next/client";
import { i18nConfig, languages } from "@/i18n/config";

/** Links to the current page in every language. */
export function LanguageSwitcher() {
  const { t } = useT("common");

  return (
    <nav aria-label={t("language")} className="flex">
      {/* usePathname suspends on pages whose params are unknown at build time. */}
      <Suspense>
        <LanguageLinks />
      </Suspense>
    </nav>
  );
}

function LanguageLinks() {
  const { path, lng: currentLanguage } = getInternalPath(
    usePathname(),
    i18nConfig,
  );

  return languages.map((language) => (
    <Button
      key={language}
      href={getLocalizedPath(path, language, i18nConfig)}
      hrefLang={language}
      lang={language}
      aria-current={language === currentLanguage ? "true" : undefined}
      color="inherit"
      size="small"
      className="min-w-0 px-2 aria-[current=true]:font-bold aria-[current=true]:underline"
    >
      {language}
    </Button>
  ));
}
