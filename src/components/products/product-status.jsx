"use client";

import { LOW_STOCK_THRESHOLD } from "@/config/products";
import { usePreferences } from "@/hooks/use-preferences";

export function StockStatus({ quantity, compact = false }) {
  const { t } = usePreferences();
  const status = quantity <= 0 ? "outOfStock" : quantity <= LOW_STOCK_THRESHOLD ? "lowStock" : "inStock";
  const styles = {
    outOfStock: "bg-red-500/10 text-red-700 dark:text-red-300",
    lowStock: "bg-amber-500/10 text-amber-800 dark:text-amber-300",
    inStock: "bg-cyan-500/10 text-cyan-800 dark:text-cyan-300",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status]}`}>
      {!compact && <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />}
      {t[status]}
    </span>
  );
}

export function ProductStatus({ active }) {
  const { t } = usePreferences();
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
      active ? "bg-blue-500/10 text-blue-700 dark:text-blue-300" : "bg-muted text-muted-foreground"
    }`}>
      {active ? t.active : t.inactive}
    </span>
  );
}

