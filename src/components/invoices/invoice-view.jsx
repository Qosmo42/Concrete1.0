"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { usePreferences } from "@/hooks/use-preferences";
import { formatBusinessDateTime } from "@/lib/business-time";
import { formatCurrency } from "@/lib/currency";

function paymentLabel(method, t) {
  return method === "CASH" ? t.cash : method === "CARD" ? t.card : t.other;
}

export default function InvoiceView({ id, completed = false, refreshFailed = false, autoPrint = false }) {
  const { t, language, invoiceLayout } = usePreferences();
  const [sale, setSale] = useState(null);
  const [timeZone, setTimeZone] = useState("Asia/Hebron");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    document.documentElement.dataset.invoiceLayout = invoiceLayout;
    return () => {
      delete document.documentElement.dataset.invoiceLayout;
    };
  }, [invoiceLayout]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(`/api/sales/${encodeURIComponent(id)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) {
          setError(result.error === "not_found" ? "not_found" : "load_error");
          return;
        }
        setSale(result.sale);
        setTimeZone(result.timeZone);
      } catch (requestError) {
        if (requestError.name !== "AbortError") setError("load_error");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (!sale || !autoPrint) return undefined;
    const timer = setTimeout(() => window.print(), 400);
    return () => clearTimeout(timer);
  }, [sale, autoPrint]);

  if (loading) {
    return <div aria-busy="true" aria-label={t.salesLoading} className="mx-auto h-96 max-w-3xl animate-pulse rounded-2xl bg-muted" />;
  }
  if (error || !sale) {
    return (
      <Card className="mx-auto grid max-w-xl justify-items-center gap-3 rounded-2xl p-8 text-center">
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error === "not_found" ? t.invoiceNotFound : t.invoiceLoadError}
        </p>
        <Button asChild variant="outline" className="min-h-11"><Link href="/sales">{t.sales}</Link></Button>
      </Card>
    );
  }

  return (
    <div className={`mx-auto max-w-4xl space-y-4 ${invoiceLayout === "receipt" ? "max-w-sm" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden" data-print-hidden>
        <Button asChild type="button" variant="outline" className="min-h-11">
          <Link href="/sales"><ArrowLeft size={17} />{t.sales}</Link>
        </Button>
        <Button type="button" className="min-h-11 gap-2" onClick={() => window.print()}>
          <Printer size={17} />{t.printInvoice}
        </Button>
      </div>

      {completed && (
        <p role="status" className="rounded-xl bg-blue-500/10 px-4 py-3 text-sm text-blue-900 dark:text-blue-100 print:hidden">
          {refreshFailed ? t.saleCompleteRefreshWarning : t.saleCompleted}
        </p>
      )}

      <Card className="invoice-print-root space-y-6 rounded-2xl p-6 shadow-sm sm:p-9" data-layout={invoiceLayout}>
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
          <div>
            <p className="text-sm font-bold text-primary">Noqta POS <span dir="rtl">| نقطة</span></p>
            <h1 className="mt-2 text-2xl font-bold">{t.invoice}</h1>
          </div>
          <div className="text-start sm:text-end">
            <p className="text-xs text-muted-foreground">{t.invoiceNumber}</p>
            <p className="mt-1 font-mono text-lg font-bold" dir="ltr">{sale.invoiceNumber}</p>
          </div>
        </header>

        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted-foreground">{t.invoiceDate}</p>
            <p className="mt-1 font-medium">{formatBusinessDateTime(sale.createdAt, language, timeZone)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t.paymentMethod}</p>
            <p className="mt-1 font-medium">{paymentLabel(sale.paymentMethod, t)}</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-start text-sm">
            <thead className="border-y bg-muted/50 text-xs text-muted-foreground">
              <tr>
                {[t.invoiceItems, t.itemCountLabel, t.unitPrice, t.lineTotal].map((heading, index) => (
                  <th key={`${index}-${heading}`} scope="col" className="px-3 py-3 font-semibold">{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {sale.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-3 py-3">
                    <p className="font-medium">{language === "ar" ? item.productNameArSnapshot : item.productNameSnapshot}</p>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground" dir="ltr">{item.skuSnapshot}</p>
                  </td>
                  <td className="px-3 py-3">{item.quantity}</td>
                  <td className="whitespace-nowrap px-3 py-3">{formatCurrency(item.unitPriceMinor, language)}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-semibold">{formatCurrency(item.lineTotalMinor, language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="ms-auto grid max-w-sm gap-2 text-sm">
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">{t.subtotal}</dt><dd>{formatCurrency(sale.subtotalMinor, language)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">{t.discountAmount}</dt><dd>−{formatCurrency(sale.discountMinor, language)}</dd></div>
          <div className="flex justify-between gap-4 border-t pt-3 text-base font-bold"><dt>{t.grandTotal}</dt><dd>{formatCurrency(sale.totalMinor, language)}</dd></div>
          <div className="flex justify-between gap-4 pt-2"><dt className="text-muted-foreground">{t.amountPaid}</dt><dd>{formatCurrency(sale.paidAmountMinor, language)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">{t.changeAmount}</dt><dd>{formatCurrency(sale.changeAmountMinor, language)}</dd></div>
        </dl>

        <footer className="border-t pt-4 text-xs leading-5 text-muted-foreground">
          <p>{t.printInstructions}</p>
        </footer>
      </Card>
    </div>
  );
}
