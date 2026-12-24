"use client";

import { usePreferences } from "@/hooks/use-preferences";
import { Card } from "@/components/ui/card";
import { BUSINESS_TIME_ZONE } from "@/config/business-time";

export default function SettingsPage() {
  const { t, language, theme, invoiceLayout, choose } = usePreferences();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{t.settings}</h1>
        <p className="text-muted-foreground">{t.settingsDescription}</p>
      </header>
      <Card className="grid gap-5 rounded-2xl p-5 sm:grid-cols-2 sm:p-6">
        <label className="grid gap-2 text-sm font-medium">
          {t.language}
          <select
            aria-label={t.language}
            className="h-11 rounded-xl border bg-background px-3"
            value={language}
            onChange={(event) => choose("language", event.target.value)}
          >
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </select>
        </label>
        <label className="grid gap-2 text-sm font-medium">
          {t.invoiceLayout}
          <select
            aria-label={t.invoiceLayout}
            className="h-11 rounded-xl border bg-background px-3"
            value={invoiceLayout}
            onChange={(event) => choose("invoiceLayout", event.target.value)}
          >
            <option value="a4">{t.invoiceLayoutA4}</option>
            <option value="receipt">{t.invoiceLayoutReceipt}</option>
          </select>
        </label>
        <label className="grid gap-2 text-sm font-medium">
          {t.theme}
          <select
            aria-label={t.theme}
            className="h-11 rounded-xl border bg-background px-3"
            value={theme}
            onChange={(event) => choose("theme", event.target.value)}
          >
            <option value="system">{t.system}</option>
            <option value="light">{t.light}</option>
            <option value="dark">{t.dark}</option>
          </select>
        </label>
        <div className="grid gap-2 text-sm sm:col-span-2">
          <span className="font-medium">{t.currency}</span>
          <p className="rounded-xl border bg-muted/50 px-3 py-3 text-muted-foreground">{t.currencyIls}</p>
        </div>
        <div className="grid gap-2 text-sm sm:col-span-2">
          <span className="font-medium">{t.businessTimeZone}</span>
          <p className="rounded-xl border bg-muted/50 px-3 py-3 text-muted-foreground" dir="ltr">{BUSINESS_TIME_ZONE}</p>
        </div>
        <p className="text-sm text-muted-foreground sm:col-span-2">{t.preferencesSaved}</p>
        <p className="rounded-xl bg-blue-500/10 p-4 text-sm leading-6 text-blue-900 dark:text-blue-100 sm:col-span-2">
          {t.localTrainingWarning}
        </p>
      </Card>
    </div>
  );
}
