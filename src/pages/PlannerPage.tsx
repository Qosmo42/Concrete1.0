import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BedsChart, type OverlayCurve } from "../components/charts/BedsChart";
import { InfectionChart } from "../components/charts/InfectionChart";
import { ShortfallBarChart } from "../components/charts/ShortfallBarChart";
import { AllocationOverTimePanel } from "../components/planner/AllocationOverTimePanel";
import { BedTypesSurgePanel } from "../components/planner/BedTypesSurgePanel";
import { FitDataPanel } from "../components/planner/FitDataPanel";
import { InterventionFinderPanel } from "../components/planner/InterventionFinderPanel";
import { UncertaintyPanel } from "../components/planner/UncertaintyPanel";
import { computeAllocationOverTime } from "../engine/analysis";
import {
  allocateBeds,
  DEFAULT_PARAMS,
  DEFAULT_ZONES,
  finalSizeFromR0,
  SCENARIO_PRESETS,
  simulateEuler,
  type SimParams,
  type ZoneConfig,
} from "../engine/seir";
import {
  paramsFromSearch,
  stateToSearch,
  zonesFromSearch,
} from "../engine/urlState";
import { useSimulation } from "../hooks/useSimulation";

type PlannerView = "officer" | "admin" | "analyst";

const VIEWS: Array<{ id: PlannerView; label: string; hint: string }> = [
  { id: "officer", label: "District Officer", hint: "Date to act, timeline & compare" },
  { id: "admin", label: "Hospital Admin", hint: "Surge beds, zones & weights" },
  { id: "analyst", label: "Analyst", hint: "All sliders, table, drift & CSV" },
];

function SliderField({
  id,
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}: {
  id: string;
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-ink">
          {label}
        </label>
        <span className="font-mono text-xs font-semibold tabular-nums text-ink">
          {valueLabel}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="sw-range"
      />
    </div>
  );
}

export function PlannerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSearch = searchParams.toString();

  const [view, setView] = useState<PlannerView>(() => {
    const v = new URLSearchParams(initialSearch).get("view");
    return v === "admin" || v === "analyst" ? v : "officer";
  });
  const [params, setParams] = useState<SimParams>(() =>
    paramsFromSearch(initialSearch)
  );
  const [zones, setZones] = useState<ZoneConfig[]>(() =>
    zonesFromSearch(initialSearch)
  );
  const [copied, setCopied] = useState(false);

  // Interactive UI controls
  const [compareAll, setCompareAll] = useState(false);
  const [scrubDay, setScrubDay] = useState<number>(111);
  const [playing, setPlaying] = useState(false);
  const [surgeExtra, setSurgeExtra] = useState(0);
  const [adminUsePeak, setAdminUsePeak] = useState(true);
  const [showTable, setShowTable] = useState(false);
  const [tableFilter, setTableFilter] = useState<"ten" | "overload">("ten");
  const [pinned, setPinned] = useState<
    Array<{
      label: string;
      peakH: number;
      peakHDay: number;
      daysOver: number;
      shortfall: number;
      buildByDay: number | null;
      attackPct: number;
    }>
  >([]);

  const { sim, baseline } = useSimulation(params);

  // Optional comparison curves for District Officer view
  const overlayCurves = useMemo<OverlayCurve[]>(() => {
    if (!compareAll) return [];
    const d40 = simulateEuler({ ...params, intDay: 40, intEff: 33 }, true);
    const d80 = simulateEuler({ ...params, intDay: 80, intEff: 33 }, true);
    const d100 = simulateEuler({ ...params, intDay: 100, intEff: 33 }, true);
    return [
      { label: "33% cut, d40", data: d40.H, color: "#1D6B63" },
      { label: "33% cut, d80", data: d80.H, color: "#9B7A2F" },
      { label: "33% cut, d100", data: d100.H, color: "#C83E2B", dashed: true },
    ];
  }, [compareAll, params]);

  // Play / Pause timeline scrubber
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setScrubDay((prev) => {
        if (prev >= 300) {
          setPlaying(false);
          return 300;
        }
        return prev + 2;
      });
    }, 65);
    return () => window.clearInterval(id);
  }, [playing]);

  const effectiveBeds = params.beds + surgeExtra;
  const adminDemand = adminUsePeak
    ? sim.peakH
    : sim.H[Math.max(0, Math.min(300, Math.round(scrubDay)))];
  const alloc = useMemo(
    () => allocateBeds(effectiveBeds, adminDemand, zones),
    [effectiveBeds, adminDemand, zones]
  );

  const totalSharePct = useMemo(
    () => zones.reduce((sum, z) => sum + z.share * 100, 0),
    [zones]
  );
  const theoreticalZ = useMemo(() => finalSizeFromR0(sim.r0), [sim.r0]);

  // Sync state to URL query so any scenario can be shared as a link
  useEffect(() => {
    const nextSearch = stateToSearch(params, zones, view);
    const current = searchParams.toString();
    const target = nextSearch.startsWith("?") ? nextSearch.slice(1) : nextSearch;
    if (current !== target) {
      setSearchParams(target, { replace: true });
    }
  }, [params, zones, view, searchParams, setSearchParams]);

  const activePresetId = useMemo(() => {
    for (const p of SCENARIO_PRESETS) {
      const match =
        (p.patch.intDay ?? params.intDay) === params.intDay &&
        (p.patch.intEff ?? params.intEff) === params.intEff &&
        (p.patch.hospPct ?? params.hospPct) === params.hospPct;
      if (match) return p.id;
    }
    return null;
  }, [params]);

  const updateParam = <K extends keyof SimParams>(key: K, val: SimParams[K]) => {
    setParams((prev) => {
      const next = { ...prev, [key]: val };
      if (key === "intDay" && Number(val) > 0 && prev.intEff === 0) {
        next.intEff = 33;
      }
      return next;
    });
  };

  const applyPreset = (patch: Partial<SimParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  };

  const resetAll = () => {
    setParams({ ...DEFAULT_PARAMS });
    setZones(DEFAULT_ZONES.map((z) => ({ ...z })));
    setSurgeExtra(0);
    setCompareAll(false);
    setPlaying(false);
    setScrubDay(111);
  };

  const normalizeShares = () => {
    const sum = zones.reduce((s, z) => s + z.share, 0);
    if (sum <= 0) return;
    setZones((prev) => prev.map((z) => ({ ...z, share: z.share / sum })));
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadCsv = () => {
    const aot = computeAllocationOverTime(sim, params.beds, zones);
    const zoneCols = zones.map((z) => `alloc_${z.shortName}`).join(",");
    const header = `day,S,E,I,R,H,limit,${zoneCols}`;
    const rows = aot.points.map((pt, idx) => {
      const allocCols = pt.givenDynamic.map((g) => g.toFixed(2)).join(",");
      return [
        pt.day,
        sim.S[idx].toFixed(2),
        sim.E[idx].toFixed(2),
        sim.I[idx].toFixed(2),
        sim.R[idx].toFixed(2),
        sim.H[idx].toFixed(2),
        params.beds,
        allocCols,
      ].join(",");
    });
    const csv = [header, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `surgewatch_N${params.N}_beds${params.beds}_d${params.intDay}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePinScenario = () => {
    const label =
      params.intEff > 0
        ? `d${params.intDay} (${params.intEff}% cut), B=${params.beds}`
        : `No action, B=${params.beds}`;
    const snap = {
      label,
      peakH: sim.peakH,
      peakHDay: sim.peakHDay,
      daysOver: sim.daysOver,
      shortfall: sim.shortfall,
      buildByDay: sim.buildByDay,
      attackPct: sim.attackRate * 100,
    };
    setPinned((prev) => [snap, ...prev].slice(0, 2));
  };

  const isOver = sim.overStart !== null;
  const buildDay = sim.buildByDay !== null ? Math.round(sim.buildByDay) : null;
  const overStart = sim.overStart !== null ? Math.round(sim.overStart) : null;
  const overEnd = sim.overEnd !== null ? Math.round(sim.overEnd) : null;

  // Scrubber status for selected day
  const safeDay = Math.max(0, Math.min(300, Math.round(scrubDay)));
  const dayH = sim.H[safeDay];
  const dayI = sim.I[safeDay];
  const dayDiff = dayH - params.beds;
  const dayStatus =
    dayDiff > 0
      ? { label: "Overloaded", cls: "text-signal bg-signal-soft border-signal" }
      : buildDay !== null && safeDay >= buildDay && safeDay < (overStart ?? 999)
      ? { label: "Build surge now", cls: "text-[#7F5F17] bg-[#FBF4E1] border-[#9B7A2F]" }
      : overEnd !== null && safeDay > overEnd
      ? { label: "Recovering", cls: "text-safe bg-safe-soft border-safe" }
      : { label: "Within limit", cls: "text-safe bg-safe-soft border-safe" };

  // Compartment table rows
  const tableRows = useMemo(() => {
    const indices: number[] = [];
    for (let d = 0; d <= 300; d++) {
      if (tableFilter === "overload") {
        const minO = Math.max(0, (overStart ?? 95) - 5);
        const maxO = Math.min(300, (overEnd ?? 128) + 5);
        if (d >= minO && d <= maxO && d % 2 === 0) indices.push(d);
      } else {
        if (d % 10 === 0) indices.push(d);
      }
    }
    return indices;
  }, [tableFilter, overStart, overEnd]);

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-10 lg:py-14">
      {/* Print-only header */}
      <div className="print-only border-b-2 border-ink pb-3 mb-6">
        <h1 className="font-serif text-2xl font-semibold">SurgeWatch Capacity Plan</h1>
        <p className="font-mono text-xs mt-1">
          N = {params.N.toLocaleString()} · Bed limit = {params.beds} · Lead time = {params.leadTime}d · R₀ = {sim.r0.toFixed(2)}
        </p>
      </div>

      {/* Page heading + actions */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-rule">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-soft">
            Interactive Planner
          </p>
          <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold text-ink">
            Model the wave, pick a date, split the beds.
          </h1>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handlePinScenario}
            className="px-3.5 py-2 border border-rule-strong bg-paper text-xs font-mono uppercase tracking-wider text-ink hover:border-ink transition-colors"
          >
            Pin to compare ({pinned.length}/2)
          </button>
          <button
            type="button"
            onClick={handleCopyLink}
            className="px-3.5 py-2 border border-rule-strong bg-paper text-xs font-mono uppercase tracking-wider text-ink hover:border-ink transition-colors"
          >
            {copied ? "Link copied" : "Copy scenario link"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 border border-rule-strong bg-paper text-xs font-mono uppercase tracking-wider text-ink hover:border-ink transition-colors"
          >
            Print plan
          </button>
          <button
            type="button"
            onClick={resetAll}
            className="px-3.5 py-2 border border-rule bg-paper-warm text-xs font-mono uppercase tracking-wider text-ink-muted hover:text-ink transition-colors"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Role tabs */}
      <div
        role="tablist"
        aria-label="Planner role view"
        className="no-print flex overflow-x-auto border-b border-rule-strong mt-6"
      >
        {VIEWS.map((v) => {
          const active = view === v.id;
          return (
            <button
              key={v.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setView(v.id)}
              className={`shrink-0 text-left px-5 py-3.5 border-b-2 transition-colors ${
                active
                  ? "border-signal text-ink"
                  : "border-transparent text-ink-muted hover:text-ink"
              }`}
            >
              <span className="block text-sm font-semibold">{v.label}</span>
              <span className="block text-xs text-ink-soft mt-0.5">{v.hint}</span>
            </button>
          );
        })}
      </div>

      {/* Action warning banner */}
      <section
        role="status"
        aria-live="polite"
        className={`mt-8 border-l-4 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print-break-inside-avoid ${
          isOver
            ? "border-signal bg-signal-soft text-ink"
            : "border-safe bg-safe-soft text-ink"
        }`}
      >
        <div>
          <p className={`font-mono text-xs uppercase tracking-[0.12em] font-semibold ${isOver ? "text-signal" : "text-safe"}`}>
            {isOver ? "Action required" : "Within capacity"}
          </p>
          <h2 className="mt-0.5 font-serif text-xl sm:text-2xl font-semibold text-ink">
            {isOver
              ? `Start opening beds by day ${buildDay}`
              : "No surge build required under this scenario"}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {isOver
              ? `Demand crosses ${params.beds} beds on day ${overStart} and stays overloaded until day ${overEnd} (${Math.round(
                  sim.daysOver
                )} days, short by ${Math.round(sim.shortfall)} beds at peak).`
              : `Peak demand reaches ${Math.round(sim.peakH)} beds on day ${Math.round(
                  sim.peakHDay
                )}, staying ${Math.round(params.beds - sim.peakH)} beds below your ${params.beds}-bed limit.`}
          </p>
        </div>
        <div className="shrink-0 font-mono text-xs font-semibold uppercase tracking-wider px-3 py-1.5 bg-paper border border-rule-strong">
          {isOver ? "Over limit" : "Safe"}
        </div>
      </section>

      {/* ==================== VIEW A: DISTRICT OFFICER ==================== */}
      {view === "officer" && (
        <div className="mt-10 space-y-9">
          {/* Scenario buttons + Compare-all toggle */}
          <div className="no-print flex flex-col md:flex-row md:items-end justify-between gap-5">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft mb-3">
                Compare a 33% transmission cut starting on:
              </p>
              <div className="flex flex-wrap gap-2">
                {SCENARIO_PRESETS.map((p) => {
                  const active = activePresetId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p.patch)}
                      className={`px-4 py-2 text-sm font-medium border transition-colors ${
                        active
                          ? "bg-ink text-paper border-ink"
                          : "bg-paper text-ink border-rule-strong hover:border-ink"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() =>
                    applyPreset({
                      beta: 0.34,
                      hospPct: 5.5,
                      beds: 280,
                      intDay: 0,
                      intEff: 0,
                    })
                  }
                  className="px-3.5 py-2 text-xs font-mono border border-dashed border-signal text-signal bg-paper hover:bg-signal-soft transition-colors"
                >
                  Chennai May 2021 style (illustrative)
                </button>
              </div>
            </div>

            <label className="inline-flex items-center gap-2.5 text-sm text-ink cursor-pointer select-none border border-rule-strong px-3.5 py-2 bg-paper-warm">
              <input
                type="checkbox"
                checked={compareAll}
                onChange={(e) => setCompareAll(e.target.checked)}
                className="accent-[#14191D] w-4 h-4"
              />
              <span>Overlay day 40 / 80 / 100 curves</span>
            </label>
          </div>

          {/* Inline quick-tune strip */}
          <div className="no-print grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 bg-paper-warm border-t border-b border-rule px-4 py-5">
            <SliderField
              id="off-beds"
              label="Available beds"
              valueLabel={`${params.beds}`}
              min={100}
              max={1000}
              step={1}
              value={params.beds}
              onChange={(v) => updateParam("beds", v)}
            />
            <SliderField
              id="off-lead"
              label="Surge build time"
              valueLabel={`${params.leadTime} d`}
              min={1}
              max={30}
              step={1}
              value={params.leadTime}
              onChange={(v) => updateParam("leadTime", v)}
            />
            <SliderField
              id="off-day"
              label="Action start day"
              valueLabel={params.intEff > 0 ? `Day ${params.intDay}` : "Off"}
              min={0}
              max={200}
              step={5}
              value={params.intDay}
              onChange={(v) => updateParam("intDay", v)}
            />
            <SliderField
              id="off-eff"
              label="Transmission cut"
              valueLabel={`${params.intEff}%`}
              min={0}
              max={70}
              step={1}
              value={params.intEff}
              onChange={(v) => updateParam("intEff", v)}
            />
          </div>

          {/* 3 decisive numbers */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 border-b border-rule pb-7 print-break-inside-avoid">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">
                Peak hospital beds
              </p>
              <p className={`mt-1.5 font-mono text-4xl font-semibold tabular-nums ${isOver ? "text-signal" : "text-safe"}`}>
                {Math.round(sim.peakH)}
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                Day {Math.round(sim.peakHDay)} (limit {params.beds})
              </p>
            </div>
            <div className="sm:border-l sm:border-rule sm:pl-8">
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">
                Days over limit
              </p>
              <p className="mt-1.5 font-mono text-4xl font-semibold tabular-nums text-ink">
                {Math.round(sim.daysOver)}
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                {isOver ? `Day ${overStart} to day ${overEnd}` : "No overload window"}
              </p>
            </div>
            <div className="sm:border-l sm:border-rule sm:pl-8">
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">
                Peak shortfall
              </p>
              <p className="mt-1.5 font-mono text-4xl font-semibold tabular-nums text-ink">
                {Math.round(sim.shortfall)}
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                {params.leadTime}-day surge build lead time
              </p>
            </div>
          </div>

          {/* Primary beds chart + click-to-scrub */}
          <div className="print-break-inside-avoid">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h3 className="font-serif text-2xl font-semibold text-ink">
                Hospital beds needed vs limit
              </h3>
              <span className="font-mono text-xs text-ink-soft">
                Click any day on the chart to inspect · R₀ = {sim.r0.toFixed(2)}
              </span>
            </div>
            <BedsChart
              sim={sim}
              baseline={baseline}
              bedLimit={params.beds}
              leadTime={params.leadTime}
              showIntervention={params.intEff > 0}
              overlayCurves={overlayCurves}
              selectedDay={safeDay}
              onSelectDay={(d) => {
                setPlaying(false);
                setScrubDay(d);
              }}
            />
          </div>

          {/* Interactive Day-by-Day Timeline Scrubber */}
          <div className="no-print border border-rule-strong bg-paper-warm p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (safeDay >= 300) setScrubDay(0);
                    setPlaying((p) => !p);
                  }}
                  className="px-4 py-1.5 bg-ink text-paper text-xs font-mono uppercase tracking-wider hover:bg-signal transition-colors"
                >
                  {playing ? "Pause" : "Play wave"}
                </button>
                <span className="font-mono text-sm font-semibold tabular-nums text-ink">
                  Day {safeDay} of 300
                </span>
                <span className={`font-mono text-[11px] uppercase tracking-wider font-semibold px-2 py-0.5 border ${dayStatus.cls}`}>
                  {dayStatus.label}
                </span>
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-1 font-mono text-xs tabular-nums text-ink-muted">
                <span>
                  Infectious: <strong className="text-ink">{Math.round(dayI).toLocaleString()}</strong>
                </span>
                <span>
                  Beds needed: <strong className="text-ink">{Math.round(dayH)}</strong>
                </span>
                <span>
                  {dayDiff > 0 ? (
                    <strong className="text-signal">+{Math.round(dayDiff)} over limit</strong>
                  ) : (
                    <strong className="text-safe">{Math.round(-dayDiff)} free</strong>
                  )}
                </span>
              </div>
            </div>

            <input
              type="range"
              aria-label="Inspect outbreak day"
              min={0}
              max={300}
              step={1}
              value={safeDay}
              onChange={(e) => {
                setPlaying(false);
                setScrubDay(Number(e.target.value));
              }}
              className="sw-range"
            />
            <div className="flex justify-between font-mono text-[10.5px] text-ink-soft mt-1.5">
              <span>Day 0</span>
              <span>Day 75</span>
              <span>Day 150</span>
              <span>Day 225</span>
              <span>Day 300</span>
            </div>
          </div>

          <UncertaintyPanel params={params} />
          <InterventionFinderPanel
            params={params}
            onApply={(day, cut) => setParams((p) => ({ ...p, intDay: day, intEff: cut }))}
          />
        </div>
      )}

      {/* ==================== VIEW B: HOSPITAL ADMIN ==================== */}
      {view === "admin" && (
        <div className="mt-10 space-y-10">
          {/* Interactive bed-budget & surge simulator */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pb-8 border-b border-rule no-print">
            <SliderField
              id="admin-beds"
              label="Base bed limit (B)"
              valueLabel={`${params.beds} beds`}
              min={100}
              max={1000}
              step={1}
              value={params.beds}
              onChange={(v) => updateParam("beds", v)}
            />
            <SliderField
              id="admin-surge"
              label="Add temporary surge beds"
              valueLabel={`+${surgeExtra} beds (total ${effectiveBeds})`}
              min={0}
              max={200}
              step={5}
              value={surgeExtra}
              onChange={setSurgeExtra}
            />
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-ink">Evaluate demand on:</span>
                <button
                  type="button"
                  onClick={() => setAdminUsePeak((p) => !p)}
                  className="font-mono text-[11px] underline underline-offset-2 text-signal"
                >
                  {adminUsePeak ? "Switch to custom day" : "Use peak day"}
                </button>
              </div>
              {adminUsePeak ? (
                <p className="font-mono text-xs text-ink-muted pt-1">
                  Peak day {Math.round(sim.peakHDay)} ({sim.peakH.toFixed(1)} beds)
                </p>
              ) : (
                <SliderField
                  id="admin-day"
                  label={`Day ${safeDay}`}
                  valueLabel={`${sim.H[safeDay].toFixed(1)} beds`}
                  min={0}
                  max={300}
                  step={1}
                  value={safeDay}
                  onChange={setScrubDay}
                />
              )}
            </div>
          </div>

          {/* Bed type breakdown cards */}
          <div className="print-break-inside-avoid">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-5">
              <h3 className="font-serif text-2xl font-semibold text-ink">
                Who gets what ({adminDemand.toFixed(1)} beds needed, {effectiveBeds} available)
              </h3>
              <span className="font-mono text-xs text-ink-soft">
                {adminUsePeak ? `Peak day ${Math.round(sim.peakHDay)}` : `Day ${safeDay}`}
                {surgeExtra > 0 ? ` · includes +${surgeExtra} surge` : ""}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {zones.map((z, idx) => {
                const demand = alloc.demands[idx];
                const got = alloc.greedy[idx];
                const unmet = alloc.unmetGreedy[idx];
                const coverage = demand > 0 ? (got / demand) * 100 : 100;
                return (
                  <div
                    key={z.id}
                    className="border-t-2 border-ink pt-4 pb-2 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h4 className="font-serif text-xl font-semibold text-ink">
                          {z.name}
                        </h4>
                        <span className="font-mono text-xs text-ink-soft">
                          w = {z.weight}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted mt-1 leading-snug">
                        {z.note}
                      </p>
                    </div>
                    <div className="mt-4">
                      <p className="font-mono text-2xl font-semibold tabular-nums text-ink">
                        {got.toFixed(1)}
                        <span className="text-sm font-normal text-ink-soft">
                          {" "}/ {demand.toFixed(1)}
                        </span>
                      </p>
                      <div className="w-full h-1.5 bg-paper-warm mt-2">
                        <div
                          className="h-full transition-all duration-200"
                          style={{
                            width: `${Math.min(100, coverage)}%`,
                            backgroundColor: unmet > 0.1 ? "#C83E2B" : "#1D6B63",
                          }}
                        />
                      </div>
                      <p className={`mt-1.5 font-mono text-[11px] ${unmet > 0.1 ? "text-signal font-semibold" : "text-safe"}`}>
                        {unmet > 0.1 ? `${unmet.toFixed(1)} beds short` : "100% covered"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Allocation table + shortfall comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 border-t border-rule pt-8 print-break-inside-avoid">
            <div className="lg:col-span-8 overflow-x-auto">
              <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
                <h4 className="font-serif text-xl font-semibold text-ink">
                  Editable zone shares &amp; priority weights
                </h4>
                <div className="no-print flex items-center gap-3 font-mono text-[11px]">
                  <span className={Math.abs(totalSharePct - 100) < 0.2 ? "text-safe" : "text-signal font-semibold"}>
                    Share sum: {totalSharePct.toFixed(0)}%
                  </span>
                  {Math.abs(totalSharePct - 100) >= 0.2 && (
                    <button
                      type="button"
                      onClick={normalizeShares}
                      className="underline underline-offset-2 text-ink hover:text-signal"
                    >
                      Normalize to 100%
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setZones(DEFAULT_ZONES.map((z) => ({ ...z })))}
                    className="underline underline-offset-2 text-ink-soft hover:text-ink"
                  >
                    Reset zones
                  </button>
                </div>
              </div>

              <table className="w-full text-sm tabular-nums border-collapse">
                <thead>
                  <tr className="border-b-2 border-ink text-left">
                    <th className="py-2.5 pr-3 font-mono text-[11px] uppercase tracking-wider text-ink-soft">Zone</th>
                    <th className="py-2.5 px-2 font-mono text-[11px] uppercase tracking-wider text-ink-soft text-right">Share %</th>
                    <th className="py-2.5 px-2 font-mono text-[11px] uppercase tracking-wider text-ink-soft text-right">Weight</th>
                    <th className="py-2.5 px-2 font-mono text-[11px] uppercase tracking-wider text-ink-soft text-right">Demand</th>
                    <th className="py-2.5 px-2 font-mono text-[11px] uppercase tracking-wider text-safe text-right">Priority</th>
                    <th className="py-2.5 px-2 font-mono text-[11px] uppercase tracking-wider text-ink-soft text-right">Equal</th>
                    <th className="py-2.5 pl-2 font-mono text-[11px] uppercase tracking-wider text-ink-soft text-right">Prop.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {zones.map((z, idx) => (
                    <tr key={z.id}>
                      <td className="py-3 pr-3 font-medium text-ink">{z.name}</td>
                      <td className="py-3 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          aria-label={`${z.name} demand share percent`}
                          value={Math.round(z.share * 100)}
                          onChange={(e) => {
                            const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            setZones((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, share: pct / 100 } : item
                              )
                            );
                          }}
                          className="w-14 px-2 py-1 border border-rule-strong bg-paper font-mono text-xs text-right text-ink"
                        />
                      </td>
                      <td className="py-3 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={20}
                          step={0.5}
                          aria-label={`${z.name} priority weight`}
                          value={z.weight}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setZones((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, weight: val } : item
                              )
                            );
                          }}
                          className="w-14 px-2 py-1 border border-rule-strong bg-paper font-mono text-xs text-right font-semibold text-ink"
                        />
                      </td>
                      <td className="py-3 px-2 font-mono text-right text-ink">
                        {alloc.demands[idx].toFixed(1)}
                      </td>
                      <td className="py-3 px-2 font-mono text-right font-semibold text-ink">
                        {alloc.greedy[idx].toFixed(1)}
                      </td>
                      <td className="py-3 px-2 font-mono text-right text-ink-muted">
                        {alloc.equal[idx].toFixed(1)}
                      </td>
                      <td className="py-3 pl-2 font-mono text-right text-ink-muted">
                        {alloc.proportional[idx].toFixed(1)}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-ink font-semibold bg-paper-warm">
                    <td className="py-3 pr-3 text-ink" colSpan={3}>
                      Weighted shortfall
                    </td>
                    <td className="py-3 px-2 font-mono text-right text-ink-muted">—</td>
                    <td className="py-3 px-2 font-mono text-right text-safe">
                      {Math.round(alloc.wsGreedy)}
                    </td>
                    <td className="py-3 px-2 font-mono text-right text-ink">
                      {Math.round(alloc.wsEqual)}
                    </td>
                    <td className="py-3 pl-2 font-mono text-right text-signal">
                      {Math.round(alloc.wsProportional)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-4 lg:border-l lg:border-rule lg:pl-8 flex flex-col justify-between gap-6">
              <div>
                <h4 className="font-serif text-xl font-semibold text-ink mb-4">
                  Shortfall comparison
                </h4>
                <ShortfallBarChart
                  wsGreedy={alloc.wsGreedy}
                  wsEqual={alloc.wsEqual}
                  wsProportional={alloc.wsProportional}
                />
              </div>
              <div className="border-t border-rule pt-4">
                {alloc.wsEqual > 0.01 ? (
                  <>
                    <p className="font-mono text-2xl font-semibold tabular-nums text-safe">
                      {alloc.pctLowerVsEqual.toFixed(1)}% lower
                    </p>
                    <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                      weighted shortfall than an equal split. Greedy assignment by highest
                      weight is mathematically optimal for this fractional knapsack problem.
                    </p>
                  </>
                ) : (
                  <p className="font-mono text-sm font-semibold text-safe">
                    Zero shortfall — all zone demand is covered.
                  </p>
                )}
              </div>
            </div>
          </div>

          <AllocationOverTimePanel
            sim={sim}
            bedLimit={effectiveBeds}
            zones={zones}
            selectedDay={safeDay}
            onSelectDay={(d) => {
              setAdminUsePeak(false);
              setScrubDay(d);
            }}
          />

          <BedTypesSurgePanel params={params} />
        </div>
      )}

      {/* ==================== VIEW C: ANALYST ==================== */}
      {view === "analyst" && (
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Controls column */}
          <aside className="lg:col-span-4 space-y-6 lg:border-r lg:border-rule lg:pr-8 no-print">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft mb-4">
                Outbreak parameters
              </p>
              <div className="space-y-4">
                <SliderField
                  id="sl-n"
                  label="Population (N)"
                  valueLabel={params.N.toLocaleString()}
                  min={20000}
                  max={500000}
                  step={10000}
                  value={params.N}
                  onChange={(v) => updateParam("N", v)}
                />
                <SliderField
                  id="sl-beta"
                  label="Transmission rate (β)"
                  valueLabel={params.beta.toFixed(2)}
                  min={0.1}
                  max={0.6}
                  step={0.01}
                  value={params.beta}
                  onChange={(v) => updateParam("beta", v)}
                />
                <SliderField
                  id="sl-inc"
                  label="Incubation period"
                  valueLabel={`${params.incubation.toFixed(1)} d`}
                  min={1}
                  max={14}
                  step={0.2}
                  value={params.incubation}
                  onChange={(v) => updateParam("incubation", v)}
                />
                <SliderField
                  id="sl-inf"
                  label="Infectious period"
                  valueLabel={`${params.infectious.toFixed(1)} d`}
                  min={2}
                  max={14}
                  step={0.5}
                  value={params.infectious}
                  onChange={(v) => updateParam("infectious", v)}
                />
              </div>
            </div>

            <div className="pt-5 border-t border-rule">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft mb-4">
                Hospital capacity
              </p>
              <div className="space-y-4">
                <SliderField
                  id="sl-hosp"
                  label="Needing a bed"
                  valueLabel={`${params.hospPct.toFixed(1)}%`}
                  min={1}
                  max={12}
                  step={0.5}
                  value={params.hospPct}
                  onChange={(v) => updateParam("hospPct", v)}
                />
                <SliderField
                  id="sl-los"
                  label="Mean length of stay"
                  valueLabel={`${params.los} d`}
                  min={2}
                  max={20}
                  step={1}
                  value={params.los}
                  onChange={(v) => updateParam("los", v)}
                />
                <SliderField
                  id="sl-beds"
                  label="Available beds (B)"
                  valueLabel={`${params.beds}`}
                  min={50}
                  max={1500}
                  step={1}
                  value={params.beds}
                  onChange={(v) => updateParam("beds", v)}
                />
                <SliderField
                  id="sl-lead"
                  label="Surge build time"
                  valueLabel={`${params.leadTime} d`}
                  min={1}
                  max={30}
                  step={1}
                  value={params.leadTime}
                  onChange={(v) => updateParam("leadTime", v)}
                />
              </div>
            </div>

            <div className="pt-5 border-t border-rule">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft mb-4">
                Intervention (step cut in <span className="normal-case">β</span>)
              </p>
              <div className="space-y-4">
                <SliderField
                  id="sl-intday"
                  label="Start day"
                  valueLabel={params.intEff > 0 ? `Day ${params.intDay}` : "Off"}
                  min={0}
                  max={200}
                  step={5}
                  value={params.intDay}
                  onChange={(v) => updateParam("intDay", v)}
                />
                <SliderField
                  id="sl-inteff"
                  label="Transmission cut"
                  valueLabel={`${params.intEff}%`}
                  min={0}
                  max={70}
                  step={1}
                  value={params.intEff}
                  onChange={(v) => updateParam("intEff", v)}
                />
              </div>
            </div>

            <div className="pt-5 border-t border-rule space-y-2.5">
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="w-full px-4 py-2.5 bg-ink text-paper text-sm font-medium hover:bg-signal transition-colors"
              >
                Download CSV (300 days)
              </button>
              <button
                type="button"
                onClick={() => setShowTable((t) => !t)}
                className="w-full px-4 py-2 border border-rule-strong bg-paper text-xs font-mono uppercase tracking-wider text-ink hover:border-ink transition-colors"
              >
                {showTable ? "Hide data table" : "Inspect day-by-day table"}
              </button>
            </div>
          </aside>

          {/* Charts + audit column */}
          <div className="lg:col-span-8 space-y-10">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 border-b border-rule pb-6">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-soft">R₀</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-ink mt-1">
                  {sim.r0.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-soft">Attack rate</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-ink mt-1">
                  {(sim.attackRate * 100).toFixed(1)}%
                </p>
              </div>
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-soft">Peak I</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-ink mt-1">
                  {Math.round(sim.peakI).toLocaleString()}
                </p>
              </div>
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-soft">S(300)</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-ink mt-1">
                  {Math.round(sim.sEnd).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="print-break-inside-avoid">
              <h3 className="font-serif text-xl font-semibold text-ink mb-3">
                Exposed and infectious curves
              </h3>
              <InfectionChart
                sim={sim}
                baseline={baseline}
                showIntervention={params.intEff > 0}
              />
            </div>

            <div className="pt-6 border-t border-rule print-break-inside-avoid">
              <h3 className="font-serif text-xl font-semibold text-ink mb-3">
                Hospital beds needed vs limit
              </h3>
              <BedsChart
                sim={sim}
                baseline={baseline}
                bedLimit={params.beds}
                leadTime={params.leadTime}
                showIntervention={params.intEff > 0}
              />
            </div>

            {/* Live mathematical verification strip */}
            <div className="border-t border-rule-strong pt-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-ink-soft">
                    Population drift (3,000 steps)
                  </p>
                  <p className="font-mono text-sm text-ink mt-1">
                    Max:{" "}
                    <strong className={sim.maxDrift < 1e-9 ? "text-safe" : "text-signal"}>
                      {sim.maxDrift.toExponential(2)}
                    </strong>{" "}
                    (&lt; 1.00e-9)
                  </p>
                </div>
                <span className={`font-mono text-[11px] font-semibold uppercase px-2 py-0.5 border ${sim.maxDrift < 1e-9 ? "border-safe text-safe bg-safe-soft" : "border-signal text-signal bg-signal-soft"}`}>
                  {sim.maxDrift < 1e-9 ? "Pass" : "Check"}
                </span>
              </div>

              <div className="sm:border-l sm:border-rule sm:pl-6">
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-soft">
                  Final-size equation check
                </p>
                <p className="font-mono text-sm text-ink mt-1">
                  z = 1 &minus; e<sup>&minus;R₀z</sup>:{" "}
                  <strong className="text-safe">{(theoreticalZ * 100).toFixed(1)}%</strong>{" "}
                  vs model {(baseline.attackRate * 100).toFixed(1)}%
                </p>
              </div>
            </div>

            {/* Toggleable Compartment Data Table */}
            {showTable && (
              <div className="border-t border-rule-strong pt-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <h4 className="font-serif text-xl font-semibold text-ink">
                    Compartment readout
                  </h4>
                  <div className="flex gap-2 font-mono text-[11px]">
                    <button
                      type="button"
                      onClick={() => setTableFilter("ten")}
                      className={`px-3 py-1 border ${tableFilter === "ten" ? "bg-ink text-paper border-ink" : "border-rule-strong text-ink"}`}
                    >
                      Every 10 days
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableFilter("overload")}
                      className={`px-3 py-1 border ${tableFilter === "overload" ? "bg-ink text-paper border-ink" : "border-rule-strong text-ink"}`}
                    >
                      Overload window
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto max-h-80 overflow-y-auto border border-rule">
                  <table className="w-full text-xs font-mono tabular-nums border-collapse">
                    <thead className="sticky top-0 bg-paper-warm border-b border-rule-strong">
                      <tr>
                        <th className="py-2 px-2.5 text-left text-ink-soft">Day</th>
                        <th className="py-2 px-2.5 text-right text-ink-soft">S</th>
                        <th className="py-2 px-2.5 text-right text-ink-soft">E</th>
                        <th className="py-2 px-2.5 text-right text-ink-soft">I</th>
                        <th className="py-2 px-2.5 text-right text-ink-soft">R</th>
                        <th className="py-2 px-2.5 text-right text-ink">Beds</th>
                        <th className="py-2 px-2.5 text-right text-signal">Over</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rule">
                      {tableRows.map((d) => {
                        const over = Math.max(0, sim.H[d] - params.beds);
                        return (
                          <tr key={d} className={over > 0 ? "bg-signal-soft/40" : ""}>
                            <td className="py-1.5 px-2.5 font-semibold text-ink">{d}</td>
                            <td className="py-1.5 px-2.5 text-right text-ink-muted">{Math.round(sim.S[d]).toLocaleString()}</td>
                            <td className="py-1.5 px-2.5 text-right text-ink-muted">{Math.round(sim.E[d]).toLocaleString()}</td>
                            <td className="py-1.5 px-2.5 text-right text-ink">{Math.round(sim.I[d]).toLocaleString()}</td>
                            <td className="py-1.5 px-2.5 text-right text-ink-muted">{Math.round(sim.R[d]).toLocaleString()}</td>
                            <td className="py-1.5 px-2.5 text-right font-semibold text-ink">{sim.H[d].toFixed(1)}</td>
                            <td className={`py-1.5 px-2.5 text-right ${over > 0 ? "font-semibold text-signal" : "text-ink-soft"}`}>
                              {over > 0 ? `+${over.toFixed(1)}` : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <FitDataPanel
              params={params}
              onUseBeta={(beta) => updateParam("beta", beta)}
            />
          </div>
        </div>
      )}

      {/* Side-by-side pinned scenario comparison (Phase 5) */}
      {pinned.length > 0 && (
        <section className="mt-12 border-t-2 border-ink pt-6 print-break-inside-avoid">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h3 className="font-serif text-xl font-semibold text-ink">
              Pinned scenario comparison
            </h3>
            <button
              type="button"
              onClick={() => setPinned([])}
              className="no-print font-mono text-[11px] underline underline-offset-4 text-ink-soft hover:text-ink"
            >
              Clear pinned
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {pinned.map((s, idx) => (
              <div key={idx} className="border border-rule-strong bg-paper-warm p-4 space-y-2">
                <p className="font-mono text-xs font-semibold text-ink">{s.label}</p>
                <div className="grid grid-cols-2 gap-2 text-xs font-mono text-ink-muted">
                  <span>Peak beds: <strong className="text-ink">{Math.round(s.peakH)} (d{Math.round(s.peakHDay)})</strong></span>
                  <span>Days over: <strong className={s.daysOver > 0 ? "text-signal" : "text-safe"}>{Math.round(s.daysOver)}</strong></span>
                  <span>Shortfall: <strong className="text-ink">{Math.round(s.shortfall)}</strong></span>
                  <span>Build by: <strong className="text-ink">{s.buildByDay !== null ? `d${Math.round(s.buildByDay)}` : "None"}</strong></span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Collapsible Assumptions & Limits panel (Phase 8) */}
      <details className="mt-12 border-t border-rule pt-5 text-sm text-ink-muted">
        <summary className="cursor-pointer font-mono text-xs uppercase tracking-[0.12em] text-ink font-semibold">
          Assumptions and honest limits
        </summary>
        <ul className="mt-3 space-y-1.5 list-disc pl-5 text-xs sm:text-sm leading-relaxed">
          <li>Equal (homogeneous) mixing across the whole population — no age groups, households, or deaths modelled.</li>
          <li>Constant disease parameters outside the single step intervention on transmission rate &beta;.</li>
          <li>Zone shares, priority weights, Monte Carlo ranges, and surge costs per bed are illustrative placeholders and can be edited live.</li>
          <li>Does not constrain nursing staff, ventilators, or liquid-oxygen supply chains.</li>
        </ul>
      </details>
    </div>
  );
}
