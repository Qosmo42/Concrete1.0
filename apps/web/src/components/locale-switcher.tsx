import { Button } from "@oneport-gtm/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@oneport-gtm/ui/components/dropdown-menu";
import { Languages } from "lucide-react";

import { m } from "@/paraglide/messages.js";
import type { Locale } from "@/paraglide/runtime.js";
import {
  getLocale,
  isLocale,
  locales,
  setLocale,
} from "@/paraglide/runtime.js";

const LOCALE_LABELS: Record<Locale, string> = {
  "zh-CN": "简体中文",
  en: "English",
};

const handleLocaleChange = (value: unknown) => {
  if (!isLocale(value) || value === getLocale()) {
    return;
  }

  void setLocale(value);
};

export function LocaleSwitcher() {
  const currentLocale = getLocale();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={m.language_switcher_label()}
            size="icon"
            variant="outline"
          />
        }
      >
        <Languages className="size-[1.2rem]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          onValueChange={handleLocaleChange}
          value={currentLocale}
        >
          {locales.map((locale) => (
            <DropdownMenuRadioItem key={locale} value={locale}>
              <span lang={locale}>{LOCALE_LABELS[locale]}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
