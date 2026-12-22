import { useMemo, useState } from "react";
import {
  DEFAULT_BED_TYPES,
  simulateBedTypes,
  type BedTypeConfig,
} from "../../engine/analysis";
import type { SimParams } from "../../engine/seir";

interface Props {
  params: SimParams;
}

export function BedTypesSurgePanel({ params }: Props) {
  const [bedTypes, setBedTypes] = useState<BedTypeConfig[]>(DEFAULT_BED_TYPES);
  const [costPerBed, setCostPerBed] = useState(250000); // illustrative placeholder INR/USD equivalent labeled clearly
  const [bedsPerWeek, setBedsPerWeek] = useState(60);

  const btResults = useMemo(
    () => simulateBedTypes(params, bedTypes),
    [params, bedTypes]
  );

  const totalShortfall = btResults.reduce((s, r) => s + r.shortfall, 0);
  const bedsNeededToBuild = Math.ceil(totalShortfall);
  const buildWeeks = bedsNeededToBuild > 0 ? bedsNeededToBuild / Math.max(1, bedsPerWeek) : 0;
  const totalCost = bedsNeededToBuild * costPerBed;

  const earliestOver = btResults
    .map((r) => r.overStart)
    .filter((d): d is number => d !== null)
    .sort((a, b) => a - b)[0] ?? null;

  const openByDay =
    earliestOver !== null ? Math.max(0, Math.round(earliestOver - params.leadTime)) : null;

  return (
    <div className="border-t border-rule-strong pt-8 space-y-8">
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">
          Phase 7 · Bed types &amp; surge cost planner (illustrative defaults)
        </p>
        <h3 className="mt-1 font-serif text-2xl font-semibold text-ink">
          Separate ICU, oxygen, and ordinary beds — the Chennai lesson
        </h3>
        <p className="mt-1 text-sm text-ink-muted">
          On 5 May 2021, Chennai had 3,687 empty ordinary beds while only 347 of 5,264 oxygen beds remained free (The Quint).
        </p>
      </div>

      {/* Editable Bed Types */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm font-mono tabular-nums border-collapse">
          <thead>
            <tr className="border-b-2 border-ink text-left">
              <th className="py-2 pr-3 text-[11px] uppercase text-ink-soft">Bed type</th>
              <th className="py-2 px-2 text-[11px] uppercase text-ink-soft text-right">Share %</th>
              <th className="py-2 px-2 text-[11px] uppercase text-ink-soft text-right">Stay (d)</th>
              <th className="py-2 px-2 text-[11px] uppercase text-ink-soft text-right">Available</th>
              <th className="py-2 px-2 text-[11px] uppercase text-ink-soft text-right">Peak need</th>
              <th className="py-2 px-2 text-[11px] uppercase text-ink-soft text-right">Over day</th>
              <th className="py-2 pl-2 text-[11px] uppercase text-signal text-right">Shortfall</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule text-xs sm:text-sm">
            {bedTypes.map((bt, idx) => {
              const res = btResults[idx];
              return (
                <tr key={bt.id} className={res.shortfall > 0.5 ? "bg-signal-soft/35" : ""}>
                  <td className="py-2.5 pr-3 font-sans font-medium text-ink">{bt.name}</td>
                  <td className="py-2.5 px-2 text-right">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      aria-label={`${bt.name} share percent`}
                      value={Math.round(bt.share * 100)}
                      onChange={(e) => {
                        const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                        setBedTypes((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, share: pct / 100 } : x))
                        );
                      }}
                      className="w-14 px-1.5 py-1 border border-rule-strong bg-paper text-right text-ink"
                    />
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    <input
                      type="number"
                      min={1}
                      max={30}
                      aria-label={`${bt.name} length of stay`}
                      value={bt.stayDays}
                      onChange={(e) => {
                        const d = Math.max(1, Number(e.target.value) || 1);
                        setBedTypes((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, stayDays: d } : x))
                        );
                      }}
                      className="w-14 px-1.5 py-1 border border-rule-strong bg-paper text-right text-ink"
                    />
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    <input
                      type="number"
                      min={1}
                      max={2000}
                      aria-label={`${bt.name} available beds`}
                      value={bt.available}
                      onChange={(e) => {
                        const a = Math.max(0, Number(e.target.value) || 0);
                        setBedTypes((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, available: a } : x))
                        );
                      }}
                      className="w-16 px-1.5 py-1 border border-rule-strong bg-paper text-right text-ink"
                    />
                  </td>
                  <td className="py-2.5 px-2 text-right font-semibold text-ink">
                    {Math.round(res.peakDemand)}
                  </td>
                  <td className="py-2.5 px-2 text-right text-ink-muted">
                    {res.overStart !== null ? `d${Math.round(res.overStart)}` : "—"}
                  </td>
                  <td className={`py-2.5 pl-2 text-right ${res.shortfall > 0.5 ? "font-semibold text-signal" : "text-safe"}`}>
                    {res.shortfall > 0.5 ? Math.round(res.shortfall) : "0"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Surge cost estimator (placeholder values clearly labeled) */}
      <div className="bg-paper-warm border border-rule p-5 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        <div className="md:col-span-5 space-y-3 text-xs font-mono no-print">
          <p className="text-[11px] uppercase tracking-wider text-ink-soft">
            Surge build cost (illustrative placeholders)
          </p>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="surge-cost">Cost per bed (units):</label>
            <input
              id="surge-cost"
              type="number"
              min={0}
              step={10000}
              value={costPerBed}
              onChange={(e) => setCostPerBed(Math.max(0, Number(e.target.value) || 0))}
              className="w-28 px-2 py-1 border border-rule-strong bg-paper text-right text-ink"
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="surge-rate">Build rate (beds/week):</label>
            <input
              id="surge-rate"
              type="number"
              min={1}
              step={5}
              value={bedsPerWeek}
              onChange={(e) => setBedsPerWeek(Math.max(1, Number(e.target.value) || 1))}
              className="w-28 px-2 py-1 border border-rule-strong bg-paper text-right text-ink"
            />
          </div>
        </div>

        <div className="md:col-span-7 md:border-l md:border-rule md:pl-6 space-y-2">
          {openByDay !== null ? (
            <>
              <p className="font-serif text-xl font-semibold text-ink">
                Open <span className="font-mono text-signal">{bedsNeededToBuild} beds</span> by day{" "}
                <span className="font-mono text-signal">{openByDay}</span>
              </p>
              <p className="text-sm text-ink-muted font-mono">
                Est. cost: <strong className="text-ink">{totalCost.toLocaleString()}</strong> units · Build duration: <strong className="text-ink">{buildWeeks.toFixed(1)} wks</strong>
              </p>
              <p className="text-xs text-ink-soft leading-relaxed">
                Start early (day {openByDay}): full surge ready before overload. Start late (day {Math.round(earliestOver ?? 0)}): wards stay short for {Math.round(buildWeeks * 7)} days while building.
              </p>
            </>
          ) : (
            <p className="font-serif text-xl font-semibold text-safe">
              Every bed type stays within available capacity.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
