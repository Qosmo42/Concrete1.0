"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import { usePreferences } from "@/hooks/use-preferences";
import { formatBusinessDateKey, formatBusinessDateTime } from "@/lib/business-time";
import { formatAggregateCurrency, formatCurrency } from "@/lib/currency";

const paymentColors = ["var(--primary)", "var(--accent-foreground)", "var(--warning)"];

function paymentLabel(method, t) {
  return method === "CASH" ? t.cash : method === "CARD" ? t.card : t.other;
}

function StatCard({ title, value }) {
  return (
    <Card className="space-y-2 rounded-2xl p-4 sm:p-5">
      <p className="text-sm text-muted-foreground">{title}</p>
      <p className="text-2xl font-bold tracking-tight">{value}</p>
    </Card>
  );
}

function ChartCard({ title, description, children }) {
  return (
    <Card className="min-w-0 space-y-3 rounded-2xl p-4 sm:p-5">
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {children}
    </Card>
  );
}

export default function SalesDashboard() {
  const { t, language } = usePreferences();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/dashboard/daily", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(t.dailySalesDescription);
        setData(await response.json());
      } catch (requestError) {
        if (requestError.name !== "AbortError") setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [t.dailySalesDescription]);

  if (loading) {
    return <div aria-busy="true" aria-label={t.salesLoading} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => <div key={index} className="h-36 animate-pulse rounded-2xl bg-muted" />)}
    </div>;
  }
  if (error || !data) {
    return <Card className="grid justify-items-center gap-3 rounded-2xl p-8 text-center">
      <p role="alert" className="text-sm text-red-700 dark:text-red-300">{t.salesLoadError}</p>
      <button type="button" className="min-h-11 rounded-xl border px-4 font-medium" onClick={() => window.location.reload()}>{t.retry}</button>
    </Card>;
  }

  const stats = data.stats;
  const noPayments = data.paymentMethods.every((method) => method.totalMinor === 0);
  const compactDate = (dateKey) => formatBusinessDateKey(dateKey, language, { weekday: "short", day: "numeric", month: "short" });
  const currencyTooltip = (value) => formatAggregateCurrency(Number(value), language);

  return (
    <div className="mx-auto max-w-[96rem] space-y-6">
      <header className="space-y-2">
        <p className="text-sm font-semibold text-primary">{t.brand}</p>
        <h1 className="text-3xl font-bold tracking-tight">{t.dashboard}</h1>
        <p className="text-sm text-muted-foreground">{t.dailySalesDescription}</p>
      </header>

      <section aria-label={t.dailySalesDashboard} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard title={t.todayRevenue} value={formatAggregateCurrency(stats.revenueMinor, language)} />
        <StatCard title={t.completedSales} value={stats.salesCount.toLocaleString(language === "ar" ? "ar-PS" : "en-IL")} />
        <StatCard title={t.itemsSold} value={stats.itemsSold.toLocaleString(language === "ar" ? "ar-PS" : "en-IL")} />
        <StatCard title={t.discountsToday} value={formatAggregateCurrency(stats.discountsMinor, language)} />
        <StatCard title={t.averageTransaction} value={formatCurrency(stats.averageTransactionMinor, language)} />
      </section>

      <section className="grid min-w-0 gap-4 xl:grid-cols-2">
        <ChartCard title={t.salesOverSevenDays} description={data.timeZone}>
          <div role="img" aria-label={`${t.salesOverSevenDays}: ${data.salesByDay.map((day) => `${compactDate(day.dateKey)} ${formatAggregateCurrency(day.totalMinor, language)}`).join(", ")}`}>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data.salesByDay} margin={{ top: 8, right: 12, left: 8, bottom: 4 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="dateKey" tickFormatter={compactDate} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                <YAxis width={72} tickFormatter={currencyTooltip} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} />
                <Tooltip
                  labelFormatter={(value) => compactDate(String(value))}
                  formatter={(value) => [currencyTooltip(value), t.todayRevenue]}
                  contentStyle={{ background: "var(--popover)", borderColor: "var(--border)", borderRadius: 12 }}
                />
                <Bar dataKey="totalMinor" name={t.todayRevenue} fill="var(--primary)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title={t.revenueTrend} description={data.timeZone}>
          <div role="img" aria-label={`${t.revenueTrend}: ${data.salesByDay.map((day) => `${compactDate(day.dateKey)} ${formatAggregateCurrency(day.totalMinor, language)}`).join(", ")}`}>
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={data.salesByDay} margin={{ top: 8, right: 12, left: 8, bottom: 4 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="dateKey" tickFormatter={compactDate} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                <YAxis width={72} tickFormatter={currencyTooltip} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} />
                <Tooltip
                  labelFormatter={(value) => compactDate(String(value))}
                  formatter={(value) => [currencyTooltip(value), t.todayRevenue]}
                  contentStyle={{ background: "var(--popover)", borderColor: "var(--border)", borderRadius: 12 }}
                />
                <Line type="monotone" dataKey="totalMinor" name={t.todayRevenue} stroke="var(--accent-foreground)" strokeWidth={3} dot={{ r: 4, fill: "var(--accent-foreground)" }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title={t.paymentBreakdown} description={t.dailySalesDescription}>
          {noPayments ? (
            <p className="grid h-[260px] place-items-center text-sm text-muted-foreground">{t.noSalesToday}</p>
          ) : (
            <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,0.8fr)]">
              <div role="img" aria-label={data.paymentMethods.map((method) => `${paymentLabel(method.method, t)}: ${formatAggregateCurrency(method.totalMinor, language)}`).join(", ")}>
                <ResponsiveContainer width="100%" height={250}>
                  <PieChart>
                    <Tooltip
                      formatter={(value) => [currencyTooltip(value), t.todayRevenue]}
                      contentStyle={{ background: "var(--popover)", borderColor: "var(--border)", borderRadius: 12 }}
                    />
                    <Pie data={data.paymentMethods.filter((method) => method.totalMinor > 0)} dataKey="totalMinor" nameKey="method" innerRadius="58%" outerRadius="82%" paddingAngle={3} stroke="var(--card)">
                      {data.paymentMethods.filter((method) => method.totalMinor > 0).map((method) => (
                        <Cell key={method.method} fill={paymentColors[["CASH", "CARD", "OTHER"].indexOf(method.method)]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="grid gap-3 text-sm">
                {data.paymentMethods.map((method, index) => (
                  <li key={method.method} className="flex items-start gap-2">
                    <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: paymentColors[index] }} />
                    <span className="min-w-0">
                      <span className="block font-medium">{paymentLabel(method.method, t)}</span>
                      <span className="block text-xs text-muted-foreground">
                        {method.salesCount} · {formatAggregateCurrency(method.totalMinor, language)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </ChartCard>

        <ChartCard title={t.topSellingProducts} description={t.dailySalesDescription}>
          {data.topProducts.length ? (
            <ol className="divide-y">
              {data.topProducts.map((product, index) => (
                <li key={product.productId} className="flex items-center gap-3 py-3 first:pt-1 last:pb-1">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-sm font-bold text-primary">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{language === "ar" ? product.nameAr : product.name}</p>
                    <p className="text-xs text-muted-foreground" dir="ltr">{product.sku} · {product.quantity}</p>
                  </div>
                  <strong className="text-sm">{formatAggregateCurrency(product.totalMinor, language)}</strong>
                </li>
              ))}
            </ol>
          ) : <p className="grid h-[260px] place-items-center text-sm text-muted-foreground">{t.noDashboardData}</p>}
        </ChartCard>

        <ChartCard title={t.recentSales} description={t.dailySalesDescription}>
          {data.recentSales.length ? (
            <ul className="divide-y">
              {data.recentSales.map((sale) => (
                <li key={sale.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                  <div className="min-w-0">
                    <Link href={`/invoices/${encodeURIComponent(sale.id)}`} className="font-mono text-sm font-semibold text-primary hover:underline" dir="ltr">{sale.invoiceNumber}</Link>
                    <p className="text-xs text-muted-foreground">{formatBusinessDateTime(sale.createdAt, language, data.timeZone)} · {sale.itemCount} {t.itemCountLabel.toLowerCase()}</p>
                  </div>
                  <div className="text-end">
                    <p className="font-semibold">{formatCurrency(sale.totalMinor, language)}</p>
                    <p className="text-xs text-muted-foreground">{paymentLabel(sale.paymentMethod, t)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="grid h-[260px] place-items-center text-sm text-muted-foreground">{t.noSalesToday}</p>}
        </ChartCard>
      </section>
    </div>
  );
}
