"use client";

import {
  CheckCircle2,
  Leaf,
  MapPin,
  Route,
  Timer,
  TrendingDown,
} from "lucide-react";
import type { OptimiseSummary } from "@/lib/types";

export function HeroKpi({
  summary,
  loading,
  lang,
}: {
  summary: OptimiseSummary | null;
  loading: boolean;
  lang: "en" | "hi";
}) {
  if (loading && !summary) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-pulse">
        <div className="lg:col-span-5 h-44 rounded-2xl bg-surface border-2 border-border" />
        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-20 rounded-2xl bg-surface border-2 border-border" />
          ))}
        </div>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-[#0B3D91]/40 bg-surface p-8 text-center shadow-sm">
        <p className="text-xl font-bold text-[#0B3D91] dark:text-sky-400">
          {lang === "hi"
            ? "बेंगलुरु डिलीवरी दिवस को अनुकूलित करने के लिए 'पूरा डेमो चलाएं' दबाएं"
            : "Click \"RUN FULL OPTIMISATION\" to compute real savings & CO₂ impact"}
        </p>
        <p className="mt-2 text-sm text-muted">
          {lang === "hi"
            ? "सभी आँकड़े लाइव LightGBM + SHAP + Google OR-Tools VRPTW द्वारा गणना किए जाते हैं।"
            : "All KPIs are computed live by LightGBM + SHAP, DIGIPIN consolidation, and Google OR-Tools VRPTW."}
        </p>
      </div>
    );
  }

  const b = summary.baseline;
  const o = summary.optimised;
  const sus = summary.sustainability;

  const tiles = [
    {
      label: lang === "hi" ? "प्रथम प्रयास सफलता" : "First-Attempt Success",
      value: `${(o.first_attempt_success_pct ?? 0).toFixed(1)}%`,
      sub: `${lang === "hi" ? "बेसलाइन" : "Baseline"} ${(b.first_attempt_success_pct ?? 0).toFixed(1)}%`,
      badge: `+${((o.first_attempt_success_pct ?? 0) - (b.first_attempt_success_pct ?? 0)).toFixed(1)} pp`,
      badgeCls: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300",
      icon: CheckCircle2,
      iconCls: "text-[#138808]",
    },
    {
      label: lang === "hi" ? "दूरी / डिलीवरी" : "Distance / Delivery",
      value: `${(o.km_per_delivery ?? 0).toFixed(3)} km`,
      sub: `${lang === "hi" ? "बेसलाइन" : "Baseline"} ${(b.km_per_delivery ?? 0).toFixed(3)} km`,
      badge: `${(((o.km_per_delivery ?? 0) / Math.max(b.km_per_delivery ?? 1, 0.001) - 1) * 100).toFixed(1)}%`,
      badgeCls: "bg-blue-100 text-[#0B3D91] border-blue-300 dark:bg-sky-500/20 dark:text-sky-300",
      icon: Route,
      iconCls: "text-[#0B3D91] dark:text-sky-400",
    },
    {
      label: lang === "hi" ? "स्टॉप में कमी" : "Stops Reduced",
      value: `${summary.consolidation.stops_reduced_pct.toFixed(1)}%`,
      sub: `${summary.consolidation.stops_before} → ${summary.consolidation.stops_after}`,
      badge: `${summary.consolidation.consolidation_ratio.toFixed(2)}× ${lang === "hi" ? "घनत्व" : "density"}`,
      badgeCls: "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-500/20 dark:text-indigo-300",
      icon: MapPin,
      iconCls: "text-indigo-600 dark:text-indigo-400",
    },
    {
      label: lang === "hi" ? "समय पर डिलीवरी" : "On-Time Rate",
      value: `${o.on_time_pct.toFixed(1)}%`,
      sub: `${lang === "hi" ? "बेसलाइन" : "Baseline"} ${b.on_time_pct.toFixed(1)}%`,
      badge: `+${(o.on_time_pct - b.on_time_pct).toFixed(1)} pp`,
      badgeCls: "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300",
      icon: Timer,
      iconCls: "text-amber-600 dark:text-amber-400",
    },
    {
      label: lang === "hi" ? "CO₂ उत्सर्जन बचत" : "CO₂ Saved / Day",
      value: sus ? `${sus.co2_saved_kg.toFixed(1)} kg` : "—",
      sub: sus ? `${sus.annual_co2_saved_tonnes.toFixed(2)} t/yr projected` : "",
      badge: sus ? `−${sus.co2_saved_pct.toFixed(1)}% ESG` : "",
      badgeCls: "bg-green-100 text-[#138808] border-green-300 dark:bg-green-500/20 dark:text-green-300",
      icon: Leaf,
      iconCls: "text-[#138808]",
    },
    {
      label: lang === "hi" ? "पेट्रोल / ईंधन बचत" : "Fuel Saved & EV Mix",
      value: sus ? `${sus.fuel_saved_litres.toFixed(1)} L` : "—",
      sub: sus ? `${sus.ev_km_share_pct.toFixed(0)}% EV km share` : "",
      badge: o.solve_ms ? `VRP ${Math.round(o.solve_ms)} ms` : "Live",
      badgeCls: "bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-700 dark:text-slate-200",
      icon: TrendingDown,
      iconCls: "text-slate-700 dark:text-slate-300",
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Authoritative Official Impact Card */}
      <div className="lg:col-span-5 rounded-2xl border-2 border-[#0B3D91] bg-[#0B3D91] text-white p-6 shadow-lg flex flex-col justify-between relative overflow-hidden">
        <div
          className="absolute top-0 left-0 right-0 h-1.5"
          style={{
            background:
              "linear-gradient(90deg,#FF9933 0%,#FF9933 33.3%,#FFFFFF 33.3%,#FFFFFF 66.6%,#138808 66.6%,#138808 100%)",
          }}
        />
        <div className="flex items-center justify-between pt-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
            <TrendingDown className="w-4 h-4" />
            {lang === "hi" ? "प्रति डिलीवरी शुद्ध बचत" : "Verified Cost Saved / Delivery"}
          </span>
          <span className="rounded-full bg-white/15 border border-white/30 px-2.5 py-0.5 text-[11px] font-mono font-semibold text-white">
            SEED #LIVE
          </span>
        </div>

        <div className="my-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-5xl xl:text-[54px] font-extrabold tracking-tight font-mono leading-none">
            ₹{Math.abs(summary.saving_per_delivery_inr).toFixed(2)}
          </span>
          <span className="rounded-xl bg-[#138808] border border-green-300/40 px-3 py-1 text-lg font-extrabold text-white font-mono shadow">
            {summary.saving_pct.toFixed(1)}% {lang === "hi" ? "बचत" : "SAVED"}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 border-t border-white/20 pt-3 text-xs">
          <div>
            <div className="text-blue-200">{lang === "hi" ? "बेसलाइन लागत" : "Baseline"}</div>
            <div className="font-mono font-bold text-base">₹{b.cost_per_delivery_inr.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-blue-200">{lang === "hi" ? "अनुकूलित लागत" : "Optimised"}</div>
            <div className="font-mono font-bold text-base text-green-300">₹{o.cost_per_delivery_inr.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-blue-200">{lang === "hi" ? "दैनिक बचत" : "Daily Saving"}</div>
            <div className="font-mono font-bold text-base text-amber-300">
              ₹{summary.total_daily_saving_inr.toLocaleString("en-IN")}
            </div>
          </div>
        </div>
      </div>

      {/* 6 Crisp High-Contrast Metric Tiles */}
      <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
        {tiles.map((t) => {
          const Icon = t.icon;
          return (
            <div
              key={t.label}
              className="rounded-2xl border-2 border-border bg-surface p-3.5 shadow-sm flex flex-col justify-between hover:border-[#0B3D91]/60 transition"
            >
              <div className="flex items-start justify-between gap-1.5">
                <span className="text-xs font-bold text-muted leading-tight">{t.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${t.iconCls}`} />
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-1">
                <span className="text-xl xl:text-2xl font-extrabold font-mono text-ink">
                  {t.value}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-1">
                <span className="text-[11px] text-muted truncate">{t.sub}</span>
                <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-mono font-bold ${t.badgeCls}`}>
                  {t.badge}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
