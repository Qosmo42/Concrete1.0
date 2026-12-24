"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownUp, FileText, Printer, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { usePreferences } from "@/hooks/use-preferences";
import { formatBusinessDateTime } from "@/lib/business-time";
import { formatCurrency } from "@/lib/currency";

function paymentLabel(method, t) {
  return method === "CASH" ? t.cash : method === "CARD" ? t.card : t.other;
}

function SaleActions({ sale, t }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild type="button" variant="outline" className="min-h-10">
        <Link href={`/invoices/${encodeURIComponent(sale.id)}`}><FileText size={16} />{t.viewInvoice}</Link>
      </Button>
      <Button asChild type="button" variant="ghost" className="min-h-10" aria-label={`${t.printInvoice}: ${sale.invoiceNumber}`}>
        <Link href={`/invoices/${encodeURIComponent(sale.id)}?print=1`} target="_blank" rel="noreferrer">
          <Printer size={16} />{t.printInvoice}
        </Link>
      </Button>
    </div>
  );
}

export default function SalesHistory() {
  const { t, language } = usePreferences();
  const [search, setSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState({ sales: [], total: 0, page: 1, totalPages: 0, timeZone: "Asia/Hebron" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const query = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: "20", sort });
    if (search.trim()) params.set("search", search.trim());
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    if (paymentMethod) params.set("paymentMethod", paymentMethod);
    return params.toString();
  }, [page, search, startDate, endDate, paymentMethod, sort]);

  const loadSales = useCallback(async (signal) => {
    setLoading(true);
    setError(false);
    try {
      const response = await fetch(`/api/sales?${query}`, { cache: "no-store", signal });
      if (!response.ok) throw new Error(t.salesLoadError);
      setResult(await response.json());
    } catch (requestError) {
      if (requestError.name !== "AbortError") setError(true);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [query, t.salesLoadError]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => loadSales(controller.signal), 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadSales, reloadKey]);

  function updateFilter(setter, value) {
    setter(value);
    setPage(1);
  }

  function saleDate(date) {
    return formatBusinessDateTime(date, language, result.timeZone);
  }

  return (
    <div className="mx-auto max-w-[90rem] space-y-6">
      <header className="space-y-2">
        <p className="text-sm font-semibold text-primary">{t.brand}</p>
        <h1 className="text-3xl font-bold tracking-tight">{t.sales}</h1>
        <p className="text-sm text-muted-foreground">{t.salesDescription}</p>
      </header>

      <Card className="grid gap-3 rounded-2xl p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <label className="relative min-w-0 xl:col-span-2">
          <span className="sr-only">{t.searchInvoices}</span>
          <Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => updateFilter(setSearch, event.target.value)}
            placeholder={t.searchInvoices}
            className="h-11 w-full rounded-xl border bg-background ps-10 pe-3 text-sm"
          />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          <span>{t.startDate}</span>
          <input type="date" value={startDate} onChange={(event) => updateFilter(setStartDate, event.target.value)} className="h-11 min-w-0 rounded-xl border bg-background px-3 text-sm text-foreground" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          <span>{t.endDate}</span>
          <input type="date" value={endDate} onChange={(event) => updateFilter(setEndDate, event.target.value)} className="h-11 min-w-0 rounded-xl border bg-background px-3 text-sm text-foreground" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          <span>{t.paymentMethod}</span>
          <select value={paymentMethod} onChange={(event) => updateFilter(setPaymentMethod, event.target.value)} className="h-11 min-w-0 rounded-xl border bg-background px-3 text-sm text-foreground">
            <option value="">{t.allPaymentMethods}</option>
            <option value="CASH">{t.cash}</option>
            <option value="CARD">{t.card}</option>
            <option value="OTHER">{t.other}</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground xl:col-span-2">
          <span>{t.sortBy}</span>
          <select value={sort} onChange={(event) => updateFilter(setSort, event.target.value)} className="h-11 min-w-0 rounded-xl border bg-background px-3 text-sm text-foreground">
            <option value="newest">{t.sortNewest}</option>
            <option value="oldest">{t.sortOldest}</option>
          </select>
        </label>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground"><strong className="text-foreground">{result.total}</strong> {t.sales.toLocaleLowerCase(language === "ar" ? "ar-PS" : "en-IL")}</p>
        <Button type="button" variant="ghost" className="min-h-10" disabled={loading} onClick={() => setReloadKey((value) => value + 1)}>
          <ArrowDownUp size={16} />{t.retry}
        </Button>
      </div>

      {error ? (
        <Card className="grid justify-items-center gap-3 rounded-2xl p-8 text-center">
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">{t.salesLoadError}</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setReloadKey((value) => value + 1)}>{t.retry}</Button>
        </Card>
      ) : loading ? (
        <div aria-busy="true" aria-label={t.salesLoading} className="grid gap-3">
          {Array.from({ length: 5 }, (_, index) => <div key={index} className="h-20 animate-pulse rounded-2xl bg-muted" />)}
        </div>
      ) : !result.sales.length ? (
        <Card className="grid justify-items-center gap-2 rounded-2xl p-10 text-center">
          <h2 className="font-semibold">{t.noSales}</h2>
          <p className="text-sm text-muted-foreground">{t.noSalesDescription}</p>
        </Card>
      ) : (
        <>
          <Card className="hidden overflow-hidden rounded-2xl md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-start text-sm">
                <thead className="bg-muted/70 text-xs text-muted-foreground">
                  <tr>
                    {[t.invoiceNumber, t.dateTime, t.itemCountLabel, t.subtotal, t.discountAmount, t.finalTotal, t.paymentMethod, t.actions].map((heading) => (
                      <th key={heading} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {result.sales.map((sale) => (
                    <tr key={sale.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-mono text-xs" dir="ltr">{sale.invoiceNumber}</td>
                      <td className="whitespace-nowrap px-4 py-3">{saleDate(sale.createdAt)}</td>
                      <td className="px-4 py-3">{sale.itemCount}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatCurrency(sale.subtotalMinor, language)}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatCurrency(sale.discountMinor, language)}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold">{formatCurrency(sale.totalMinor, language)}</td>
                      <td className="whitespace-nowrap px-4 py-3">{paymentLabel(sale.paymentMethod, t)}</td>
                      <td className="px-4 py-2"><SaleActions sale={sale} t={t} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <div className="grid gap-3 md:hidden">
            {result.sales.map((sale) => (
              <Card key={sale.id} className="space-y-3 rounded-2xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-semibold" dir="ltr">{sale.invoiceNumber}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{saleDate(sale.createdAt)}</p>
                  </div>
                  <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{paymentLabel(sale.paymentMethod, t)}</span>
                </div>
                <dl className="grid grid-cols-2 gap-3 border-y py-3 text-sm">
                  <div><dt className="text-xs text-muted-foreground">{t.itemCountLabel}</dt><dd className="mt-1 font-medium">{sale.itemCount}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">{t.paymentMethod}</dt><dd className="mt-1 font-medium">{paymentLabel(sale.paymentMethod, t)}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">{t.subtotal}</dt><dd className="mt-1 font-medium">{formatCurrency(sale.subtotalMinor, language)}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">{t.discountAmount}</dt><dd className="mt-1 font-medium">{formatCurrency(sale.discountMinor, language)}</dd></div>
                  <div className="col-span-2 flex justify-between gap-3 border-t pt-2"><dt className="font-semibold">{t.finalTotal}</dt><dd className="font-bold">{formatCurrency(sale.totalMinor, language)}</dd></div>
                </dl>
                <SaleActions sale={sale} t={t} />
              </Card>
            ))}
          </div>
          <nav aria-label={t.sales} className="flex flex-wrap items-center justify-center gap-3">
            <Button type="button" variant="outline" className="min-h-11" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>{t.previousPage}</Button>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {t.pageLabel} {page} {t.ofLabel} {result.totalPages}
            </p>
            <Button type="button" variant="outline" className="min-h-11" disabled={page >= result.totalPages} onClick={() => setPage((value) => value + 1)}>{t.nextPage}</Button>
          </nav>
        </>
      )}
    </div>
  );
}

const pageSizeForSales = 20;
