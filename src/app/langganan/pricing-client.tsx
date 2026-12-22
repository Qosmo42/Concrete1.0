"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuthSession } from "@/app/_hooks/use-membership";
import {
  calculateYearlySavings,
  formatRupiah,
  getDisplayPlanPrice,
  getTierLabel,
  plansData,
} from "@/lib/membership";
import { upgradeSessionTier } from "@/lib/membership-storage";
import type { BillingCycle, MembershipTier } from "@/lib/membership-types";
import { CheckIcon, CrownIcon } from "@/app/_components/icons";

export function PricingClient() {
  const session = useAuthSession();
  const [cycle, setCycle] = useState<BillingCycle>("yearly");
  const [activatedTier, setActivatedTier] = useState<Exclude<
    MembershipTier,
    "guest"
  > | null>(null);

  const savings = calculateYearlySavings(149000, 1428000);

  const handleActivate = (tier: Exclude<MembershipTier, "guest">): void => {
    upgradeSessionTier(tier);
    setActivatedTier(tier);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold tracking-wider text-primary uppercase">
          Paket Langganan Membership
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          Investasi sederhana untuk akses komunitas sepanjang tahun
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
          Pilih fleksibilitas Bulanan atau hemat{" "}
          {formatRupiah(savings.savingsAmount)} ({savings.savingsPercent}%)
          dengan paket Tahunan. Aktivasi simulasi langsung membuka seluruh
          konten Pro.
        </p>

        <div
          role="group"
          aria-label="Pilih siklus tagihan"
          className="mt-7 inline-flex items-center rounded-xl border border-border bg-card p-1"
        >
          <button
            type="button"
            onClick={() => setCycle("monthly")}
            aria-pressed={cycle === "monthly"}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              cycle === "monthly"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Bulanan
          </button>
          <button
            type="button"
            onClick={() => setCycle("yearly")}
            aria-pressed={cycle === "yearly"}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              cycle === "yearly"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Tahunan
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                cycle === "yearly"
                  ? "bg-pro-surface text-pro"
                  : "bg-accent text-accent-foreground"
              }`}
            >
              Hemat {plansData.discountPercent}%
            </span>
          </button>
        </div>
      </div>

      {activatedTier && (
        <div
          role="status"
          className="mx-auto mt-8 flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-success/35 bg-success-surface px-5 py-4 text-sm text-success"
        >
          <p>
            Status akun diperbarui menjadi{" "}
            <strong>{getTierLabel(activatedTier)}</strong>. Seluruh konten Pro
            kini siap diakses.
          </p>
          <Link
            href="/konten"
            className="rounded-lg bg-success px-3.5 py-1.5 text-xs font-semibold text-white"
          >
            Buka Konten Pro
          </Link>
        </div>
      )}

      <div className="mt-10 grid gap-6 lg:grid-cols-3">
        {plansData.plans.map((plan) => {
          const price = getDisplayPlanPrice(plan, cycle);
          const isCurrent = session.tier === plan.id;
          const isYearlyHighlight =
            cycle === "yearly" && plan.id === "pro_yearly";
          const isMonthlyHighlight =
            cycle === "monthly" && plan.id === "pro_monthly";
          const emphasized = isYearlyHighlight || isMonthlyHighlight;

          return (
            <div
              key={plan.id}
              className={`relative flex flex-col rounded-2xl border p-6 transition-shadow sm:p-7 ${
                emphasized
                  ? "border-primary bg-card shadow-lg ring-1 ring-primary/20"
                  : "border-border bg-card"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-foreground">
                  {plan.name}
                </h2>
                {plan.badge && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      plan.id === "pro_yearly"
                        ? "bg-pro-surface text-pro"
                        : "bg-secondary text-secondary-foreground"
                    }`}
                  >
                    {plan.id === "pro_yearly" && (
                      <CrownIcon width={12} height={12} />
                    )}
                    {plan.badge}
                  </span>
                )}
              </div>

              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {plan.tagline}
              </p>

              <div className="mt-6 border-b border-border/70 pb-6">
                <p className="text-3xl font-bold tracking-tight text-foreground tabular-nums">
                  {price.primary}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {price.subtitle}
                </p>
              </div>

              <ul className="mt-6 flex-1 space-y-3 text-sm text-foreground">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <CheckIcon
                      width={16}
                      height={16}
                      className="mt-0.5 shrink-0 text-success"
                    />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => handleActivate(plan.id)}
                className={`mt-8 w-full rounded-xl px-4 py-3 text-sm font-semibold transition-opacity hover:opacity-90 ${
                  isCurrent
                    ? "border border-success/40 bg-success-surface text-success"
                    : emphasized
                      ? "bg-primary text-primary-foreground"
                      : "border border-border bg-background text-foreground hover:bg-muted"
                }`}
              >
                {isCurrent ? "Paket Aktif Saat Ini" : plan.ctaLabel}
              </button>
            </div>
          );
        })}
      </div>

      {/* Comparison Table */}
      <section className="mt-16">
        <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          Perbandingan fitur antar paket
        </h2>
        <div className="mt-5 overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="px-5 py-3.5 font-semibold text-foreground">
                  Fitur
                </th>
                <th className="px-4 py-3.5 text-center font-semibold text-foreground">
                  Gratis
                </th>
                <th className="px-4 py-3.5 text-center font-semibold text-foreground">
                  Pro Bulanan
                </th>
                <th className="px-4 py-3.5 text-center font-semibold text-primary">
                  Pro Tahunan
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {plansData.comparison.map((row) => {
                const renderVal = (val: boolean | string) => {
                  if (typeof val === "boolean") {
                    return val ? (
                      <span className="inline-flex justify-center text-success">
                        <CheckIcon width={16} height={16} />
                      </span>
                    ) : (
                      <span className="text-muted-foreground/60">—</span>
                    );
                  }
                  return (
                    <span className="text-xs font-medium text-foreground">
                      {val}
                    </span>
                  );
                };

                return (
                  <tr key={row.label}>
                    <td className="px-5 py-3.5 text-foreground">{row.label}</td>
                    <td className="px-4 py-3.5 text-center">
                      {renderVal(row.free)}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      {renderVal(row.proMonthly)}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      {renderVal(row.proYearly)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto mt-16 max-w-3xl">
        <h2 className="text-center text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          Pertanyaan yang sering diajukan
        </h2>
        <div className="mt-6 space-y-3">
          {plansData.faqs.map((faq) => (
            <details
              key={faq.id}
              className="group rounded-2xl border border-border bg-card p-5"
            >
              <summary className="cursor-pointer list-none font-semibold text-foreground">
                {faq.question}
              </summary>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
