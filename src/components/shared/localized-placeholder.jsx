"use client";

import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { usePreferences } from "@/hooks/use-preferences";

export function LocalizedPlaceholder({ pageKey }) {
  const { t } = usePreferences();
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-2">
        <p className="text-sm font-semibold text-primary">{t.brand}</p>
        <h1 className="text-3xl font-bold tracking-tight">{t[pageKey]}</h1>
        <p className="max-w-2xl text-muted-foreground">{t[`${pageKey}Description`]}</p>
      </header>
      <Card className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
        <div className="flex items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <CheckCircle2 size={22} />
          </span>
          <div className="space-y-2">
            <h2 className="text-lg font-semibold">{t.foundationReady}</h2>
            <p className="text-sm leading-6 text-muted-foreground">{t.foundationDescription}</p>
            <p className="inline-flex items-center gap-2 pt-2 text-sm font-medium text-primary">
              {t.nextTask}: {t.nextTaskName}
              <ArrowUpRight size={16} aria-hidden="true" />
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
