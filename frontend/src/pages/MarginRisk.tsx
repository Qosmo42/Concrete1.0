import { useMemo, useState } from "react";
import type { ChartTokens } from "../charts/theme";
import { modelColor } from "../charts/theme";
import { EChart } from "../charts/EChart";
import { breachTimelineOption, lineChartOption, varChartOption } from "../charts/options";
import { Card, EmptyState, Note, PassFail, Segmented, Select, TableWrap, Tag, Td, Th, Toggle } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { LOW_POWER_DAYS, backtestRange, coversOos } from "../lib/backtest";
import { backtestFor, clampRange, countAvailable, findInstrument, presetRange, rangeIndices, slice, type Preset, type Range } from "../lib/filters";
import { frac, num, pct, pval } from "../lib/format";
import { MODEL_KEYS, MODEL_LABEL, MODEL_ORIGIN } from "../lib/models";
import type { Dashboard, ModelKey } from "../types/dashboard";

const PRESETS: { value: Preset; label: string }[] = [
  { value: "oos", label: "Out-of-sample" },
  { value: "full", label: "Full sample" },
  { value: "last1y", label: "Last 12 months" },
  { value: "covid19", label: "COVID-19" },
  { value: "adani_hindenburg", label: "Adani / Hindenburg" },
];

export function MarginRisk({ d, t }: { d: Dashboard; t: ChartTokens }) {
  const [name, setName] = useState(d.margin.instruments[0].name);
  const inst = findInstrument(d, name);
  const dates = inst.series.dates;
  const [preset, setPreset] = useState<Preset | "custom">("oos");
  const [range, setRange] = useState<Range>(() => presetRange(d, inst, "oos"));
  const [level, setLevel] = useState<"0.99" | "0.95">("0.99");
  const [models, setModels] = useState<Record<ModelKey, boolean>>({ garch_t: true, ewma: true, hist21: false, hs500: false });
  const [breachModel, setBreachModel] = useState<ModelKey>("garch_t");
  const [stressKey, setStressKey] = useState(d.margin.stress_windows[1]?.key ?? d.margin.stress_windows[0].key);
  const lv = Number(level);

  const applyPreset = (p: Preset) => {
    setPreset(p);
    setRange(presetRange(d, inst, p));
  };
  const setDate = (k: "start" | "end", v: string) => {
    if (!v) return;
    setPreset("custom");
    setRange((r) => clampRange(dates, { ...r, [k]: v }));
  };

  const idx = useMemo(() => rangeIndices(dates, range), [dates, range]);
  const xs = useMemo(() => slice(dates, idx), [dates, idx]);
  const active = MODEL_KEYS.filter((k) => models[k]);
  const varKey = lv === 0.99 ? "var99_pct" : "var95_pct";
  const breachKey = lv === 0.99 ? "breach_dates_99" : "breach_dates_95";
  const oosInRange = countAvailable(slice(inst.series.var99_pct.garch_t, idx));

  // Backtests: the published full-period results, or the same tests recomputed in the browser for the
  // selected range from the published daily VaR and breach dates (models are not re-run).
  const published = coversOos(range, d.margin.oos_start, d.margin.oos_end);
  const bts = useMemo(() => Object.fromEntries(MODEL_KEYS.map((k) => [k,
    published ? backtestFor(inst, k, lv)! : backtestRange(inst, k, lv, range)])) as Record<ModelKey, ReturnType<typeof backtestRange>>,
  [published, inst, lv, range]);
  const btDays = bts.garch_t?.days ?? 0;
  const effStart = range.start > d.margin.oos_start ? range.start : d.margin.oos_start;
  const effEnd = range.end < d.margin.oos_end ? range.end : d.margin.oos_end;

  const volOpt = useMemo(() => lineChartOption(t, xs, [
    ...active.filter((k) => k !== "hs500").map((k) => ({
      name: MODEL_LABEL[k], data: slice(inst.series.vol_ann_pct[k as "garch_t" | "ewma" | "hist21"], idx), color: modelColor(t, k),
    })),
    { name: "GARCH in-sample (context)", data: slice(inst.series.vol_ann_pct.garch_insample, idx), color: t.neutral, dashed: true, width: 1 },
  ], "Annualised volatility", { min: 0 }), [t, xs, active, inst, idx]);

  const varOpt = useMemo(() => varChartOption(t, xs, slice(inst.series.ret_pct, idx),
    active.map((k) => ({ name: `−VaR ${MODEL_LABEL[k]}`, data: slice(inst.series[varKey][k], idx), color: modelColor(t, k) })),
    inst.series[breachKey][breachModel], `Breach (${MODEL_LABEL[breachModel]})`), [t, xs, inst, idx, active, varKey, breachKey, breachModel]);

  const timelineOpt = useMemo(() => breachTimelineOption(t, xs,
    MODEL_KEYS.map((k) => ({ name: MODEL_LABEL[k], dates: inst.series[breachKey][k], color: modelColor(t, k) }))), [t, xs, inst, breachKey]);

  const marginOpt = useMemo(() => lineChartOption(t, xs,
    active.map((k) => ({ name: MODEL_LABEL[k], data: slice(inst.series.margin_pct[k], idx), color: modelColor(t, k) })),
    "% of position", {
      markAreas: d.margin.stress_windows.filter((w) => w.end >= range.start && w.start <= range.end)
        .map((w) => ({ name: w.name, start: w.start < xs[0] ? xs[0] : w.start, end: w.end > xs[xs.length - 1] ? xs[xs.length - 1] : w.end })),
    }), [t, xs, active, inst, idx, d.margin.stress_windows, range]);

  const stressWin = d.margin.stress_windows.find((w) => w.key === stressKey)!;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Margin Risk Monitor"
        lede={<>Rolling 500-day GARCH(1,1)-t against EWMA, 21-day historical volatility and 500-day historical simulation.
          One-day VaR is backtested with Kupiec and Christoffersen tests. {d.margin.margin_proxy_definition}</>}
      />

      <div className="no-print card sticky top-[52px] z-[5] flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-line bg-surface px-4 py-2.5">
        <Select label="Instrument" value={name} onChange={(v) => { setName(v); }}
          options={d.margin.instruments.map((i) => ({ value: i.name, label: `${i.name} (${i.ticker})` }))} />
        <Segmented label="Date range" value={preset === "custom" ? ("" as Preset) : preset} options={PRESETS} onChange={applyPreset} />
        <label className="flex items-center gap-1.5 text-xs text-muted">From
          <input type="date" aria-label="Start date" value={range.start} min={dates[0]} max={dates[dates.length - 1]}
            onChange={(e) => setDate("start", e.target.value)} className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-xs text-ink" />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted">to
          <input type="date" aria-label="End date" value={range.end} min={dates[0]} max={dates[dates.length - 1]}
            onChange={(e) => setDate("end", e.target.value)} className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-xs text-ink" />
        </label>
        <Segmented label="VaR level" value={level} onChange={setLevel} options={[{ value: "0.99", label: "99% VaR" }, { value: "0.95", label: "95% VaR" }]} />
        <div className="flex flex-wrap items-center gap-3">
          {MODEL_KEYS.map((k) => (
            <Toggle key={k} label={MODEL_LABEL[k]} color={modelColor(t, k)} checked={models[k]} onChange={(v) => setModels((m) => ({ ...m, [k]: v }))} />
          ))}
        </div>
      </div>

      <Card title={`Model comparison · ${inst.name} · ${level === "0.99" ? "99" : "95"}% one-day VaR`}
        subtitle={published
          ? `Full out-of-sample period ${d.margin.oos_start} to ${d.margin.oos_end} (published results); significance 5%`
          : btDays > 0
            ? `Selected range ${effStart} to ${effEnd} · ${btDays} days · tests recomputed in the browser from the published daily VaR and breaches; significance 5%`
            : "Selected range"}
        actions={<Tag tone={published ? "accent" : "neutral"}>{published ? "Published" : "Recomputed for range"}</Tag>}>
        {btDays === 0 ? (
          <EmptyState title="No out-of-sample VaR in this range">
            Backtests need out-of-sample VaR, which starts on {d.margin.oos_start}. Choose a range that overlaps {d.margin.oos_start} to {d.margin.oos_end}.
          </EmptyState>
        ) : (<>
        {!published && btDays < LOW_POWER_DAYS && (
          <Note>Only {btDays} days in this range ({num(btDays * (1 - lv), 1)} breaches expected at this level). Coverage and independence tests have little power over short periods; treat the results as indicative.</Note>
        )}
        <TableWrap caption="Backtest results by model">
          <thead><tr><Th>Model</Th><Th>Origin</Th><Th right>Breaches / expected</Th><Th right>Rate</Th><Th right>Kupiec LR</Th><Th>Kupiec</Th><Th right>Christ. LR</Th><Th>Christoffersen</Th><Th right>CC p (ref.)</Th></tr></thead>
          <tbody>
            {MODEL_KEYS.map((k) => {
              const b = bts[k];
              if (!b) return null;
              return (
                <tr key={k}>
                  <Td><span className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block h-[3px] w-3 rounded" style={{ background: modelColor(t, k) }} />{MODEL_LABEL[k]}</span></Td>
                  <Td><Tag tone={MODEL_ORIGIN[k] === "original" ? "accent" : "neutral"}>{MODEL_ORIGIN[k]}</Tag></Td>
                  <Td right>{b.breaches} / {num(b.expected_breaches, 1)}</Td><Td right>{pct(b.breach_rate_pct)}</Td>
                  <Td right>{num(b.kupiec.statistic)}</Td><Td><PassFail passed={b.kupiec.passed} p={pval(b.kupiec.p_value)} /></Td>
                  <Td right>{num(b.christoffersen.statistic)}</Td><Td><PassFail passed={b.christoffersen.passed} p={pval(b.christoffersen.p_value)} /></Td>
                  <Td right>{pval(b.conditional_coverage.p_value)}</Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
        <ul className="mt-3 space-y-1 text-xs leading-relaxed text-muted">
          {MODEL_KEYS.filter((k) => models[k] && bts[k]).map((k) => <li key={k}><span className="font-medium text-ink">{MODEL_LABEL[k]}:</span> {bts[k]!.interpretation}</li>)}
        </ul>
        </>)}
        <Note>
          Forecast accuracy over the full out-of-sample period (QLIKE, lower is better): GARCH-t {num(inst.accuracy.qlike.garch_t, 4)}, EWMA {num(inst.accuracy.qlike.ewma, 4)}, 21-day {num(inst.accuracy.qlike.hist21, 4)}.
          GARCH-t vs 21-day: {pct(inst.accuracy.vs_hist21.qlike_gain_pct, 1)} lower loss (Diebold-Mariano p {pval(inst.accuracy.vs_hist21.dm_p)});
          vs EWMA: {pct(inst.accuracy.vs_ewma.qlike_gain_pct, 1)} (p {pval(inst.accuracy.vs_ewma.dm_p)}). The joint conditional-coverage (CC) p-value is shown for reference; the pass rule uses Kupiec and Christoffersen independence, as in the original research.
        </Note>
      </Card>

      {xs.length === 0 ? (
        <EmptyState title="No observations in the selected date range">Choose a range between {dates[0]} and {dates[dates.length - 1]}.</EmptyState>
      ) : (
        <>
          <div className="grid gap-5 xl:grid-cols-2">
            <Card title="Volatility forecasts" subtitle={`${inst.name} · annualised · ${range.start} to ${range.end}`}>
              <EChart option={volOpt} height={300} label={`Line chart of annualised volatility forecasts for ${inst.name}`} />
              <Note>GARCH-t values exist only out-of-sample (from {d.margin.oos_start}). The dashed in-sample GARCH line uses full-sample parameters and is context only. Historical simulation has no volatility forecast.</Note>
            </Card>
            <Card title={`Daily returns vs ${level === "0.99" ? "99" : "95"}% VaR`} subtitle="Bars: daily log return (%). Lines: −VaR. Triangles: breaches."
              actions={<Select label="Breaches for" value={breachModel} onChange={setBreachModel} options={MODEL_KEYS.map((k) => ({ value: k, label: MODEL_LABEL[k] }))} />}>
              {oosInRange === 0 && <EmptyState title="No out-of-sample VaR in this range">The selected range precedes the out-of-sample period ({d.margin.oos_start}); VaR and breaches are unavailable rather than zero.</EmptyState>}
              {oosInRange > 0 && <EChart option={varOpt} height={300} label={`Returns and VaR thresholds for ${inst.name}`} />}
            </Card>
          </div>

          <Card title="Breach timeline" subtitle={`${level === "0.99" ? "99" : "95"}% VaR breaches by model · ${range.start} to ${range.end}`}>
            {oosInRange === 0 ? <EmptyState title="No backtest observations in this range" /> : <EChart option={timelineOpt} height={170} label="Breach timeline by model" />}
          </Card>

          <div className="grid gap-5 xl:grid-cols-3">
            <Card className="xl:col-span-2" title="Margin proxy and procyclicality" subtitle="Illustrative VaR-derived proxy (99% VaR × √2), % of position. Shaded: stress windows.">
              {oosInRange === 0 ? <EmptyState title="Margin proxy unavailable in this range" /> : <EChart option={marginOpt} height={280} label={`Margin proxy by model for ${inst.name}`} />}
              <TableWrap caption="Procyclicality diagnostics">
                <thead><tr><Th>Model</Th><Th right>Latest</Th><Th right>Peak / trough</Th><Th right>Ratio</Th><Th right>Max 1d</Th><Th right>Max 5d</Th><Th right>Max 20d</Th><Th right>Days &gt;25% (5d)</Th><Th right>Corr 5d margin vs prior 5d return</Th></tr></thead>
                <tbody>
                  {MODEL_KEYS.map((k) => {
                    const mm = inst.margin_metrics[k];
                    return (
                      <tr key={k}>
                        <Td>{MODEL_LABEL[k]}</Td><Td right>{pct(mm.end_pct)}</Td><Td right>{pct(mm.peak_pct)} / {pct(mm.trough_pct)}</Td>
                        <Td right>{num(mm.peak_to_trough, 1)}×</Td><Td right>{frac(mm.max_1d_increase, 0)}</Td><Td right>{frac(mm.max_5d_increase, 0)}</Td>
                        <Td right>{frac(mm.max_20d_increase, 0)}</Td><Td right>{mm.sharp_increase_days ?? "–"}</Td><Td right>{num(mm.corr_margin5d_prior_return5d)}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </TableWrap>
              <Note>Full out-of-sample period. A responsive model reacts quickly to new volatility (and passes backtests) but moves the proxy sharply; 500-day historical simulation is stable but slow. Negative correlation = the proxy rises after losses (procyclical). "–" means not applicable or unavailable.</Note>
            </Card>
            <Card title="Sharp increases (GARCH-t)" subtitle="Episodes where the 5-day rise exceeded 25%">
              {inst.margin_events.garch_t.length === 0 ? <EmptyState title="No sharp increases" /> : (
                <TableWrap caption="Sharp increase episodes">
                  <thead><tr><Th>Peak date</Th><Th right>5d rise</Th><Th right>Proxy</Th><Th right>Days</Th></tr></thead>
                  <tbody>
                    {[...inst.margin_events.garch_t].sort((a, b) => b.max_5d_increase - a.max_5d_increase).slice(0, 10).map((e) => (
                      <tr key={e.start}><Td>{e.peak_date}</Td><Td right>{frac(e.max_5d_increase, 0)}</Td><Td right>{pct(e.margin_at_peak_pct)}</Td><Td right>{e.days}</Td></tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
              <Note>{inst.margin_events.garch_t.length} episodes in total; top 10 by size.</Note>
            </Card>
          </div>
        </>
      )}

      <Card title="Stress-window replay" subtitle={stressWin.description}
        actions={<>
          <Select label="Window" value={stressKey} onChange={setStressKey} options={d.margin.stress_windows.map((w) => ({ value: w.key, label: `${w.name} (${w.start} to ${w.end})` }))} />
          <button className="rounded-md border border-line px-2.5 py-1 text-xs text-ink hover:bg-surface-2" onClick={() => applyPreset(stressKey as Preset)}>Replay in charts</button>
        </>}>
        <TableWrap caption="Stress window by instrument">
          <thead><tr><Th>Instrument</Th><Th right>Days</Th><Th right>Out-of-sample</Th><Th right>Cum. return</Th><Th>Worst day</Th><Th right>Peak vol GARCH-t</Th><Th right>Peak vol EWMA</Th><Th right>Breaches GARCH-t / EWMA</Th><Th right>Margin rise GARCH-t</Th></tr></thead>
          <tbody>
            {d.margin.instruments.map((i) => {
              const s = i.stress.find((x) => x.window === stressKey)!;
              return (
                <tr key={i.name}>
                  <Td>{i.name}</Td><Td right>{s.observations}</Td><Td right>{s.oos_observations}</Td><Td right>{pct(s.cumulative_return_pct, 1)}</Td>
                  <Td>{s.worst_day ? `${s.worst_day} (${pct(s.worst_return_pct, 1)})` : "–"}</Td>
                  <Td right>{pct(s.peak_vol_ann_pct.garch_t, 1)}</Td><Td right>{pct(s.peak_vol_ann_pct.ewma, 1)}</Td>
                  <Td right>{s.breaches_99.garch_t ?? "–"} / {s.breaches_99.ewma ?? "–"}</Td><Td right>{pct(s.margin_change_pct.garch_t, 1)}</Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
        <Note>{inst.stress.find((x) => x.window === stressKey)!.note}</Note>
        {d.margin.stress_peer_observations.filter((o) => o.window === stressKey).length > 0 && (
          <>
            <h3 className="mt-4 text-xs font-semibold text-ink">Adani group stocks in the peer universe (dividend-adjusted closes)</h3>
            <TableWrap caption="Adani group stocks during the window">
              <thead><tr><Th>Ticker</Th><Th>Sector</Th><Th right>Days</Th><Th right>Cum. return</Th><Th>Worst day</Th><Th right>Max drawdown</Th></tr></thead>
              <tbody>
                {d.margin.stress_peer_observations.filter((o) => o.window === stressKey).map((o) => (
                  <tr key={o.ticker}><Td>{o.ticker}</Td><Td>{o.sector ?? "–"}</Td><Td right>{o.observations}</Td><Td right>{pct(o.cumulative_return_pct, 1)}</Td>
                    <Td>{o.worst_day} ({pct(o.worst_return_pct, 1)})</Td><Td right>{pct(o.max_drawdown_pct, 1)}</Td></tr>
                ))}
              </tbody>
            </TableWrap>
            <Note>No Adani stock is in the margin-monitor instrument set, so no VaR is shown for them; only realised price behaviour from the peer-universe snapshot.</Note>
          </>
        )}
      </Card>

      <Card title={`Full-sample GARCH(1,1)-t · ${inst.name}`} subtitle={`Estimated on all returns from ${d.reporting_period.full_sample_start}; diagnostic only (not used for out-of-sample VaR)`}>
        <div className="grid gap-4 md:grid-cols-2">
          <TableWrap caption="Full-sample parameters">
            <tbody>
              {([["ω (omega)", num(inst.full_sample.omega, 4)], ["α (alpha)", `${num(inst.full_sample.alpha, 3)} (p ${pval(inst.full_sample.p_alpha)})`],
                ["β (beta)", `${num(inst.full_sample.beta, 3)} (p ${pval(inst.full_sample.p_beta)})`], ["Persistence α+β", num(inst.full_sample.persistence, 3)],
                ["Half-life (days)", num(inst.full_sample.half_life_days, 1)], ["Long-run volatility (ann.)", pct(inst.full_sample.long_run_vol_ann_pct, 1)],
                ["ν (t degrees of freedom)", num(inst.full_sample.nu, 2)], ["Converged", inst.full_sample.converged ? "Yes" : "No"]] as const).map(([k, v]) => (
                <tr key={k}><Td className="text-muted">{k}</Td><Td right>{v}</Td></tr>
              ))}
            </tbody>
          </TableWrap>
          <div>
            <h3 className="text-xs font-semibold text-ink">Corporate-action screen (|return| &gt; 20%)</h3>
            {inst.jumps.length === 0 ? <p className="mt-1 text-xs text-muted">No suspicious one-day moves.</p> : (
              <ul className="mt-1 text-xs text-muted">
                {inst.jumps.map((j) => {
                  const standard = [0.5, 0.2, 0.1].some((r) => Math.abs(j.price_ratio - r) < 0.03);
                  return <li key={j.date}>{j.date}: {pct(j.return_pct)} (price ratio {num(j.price_ratio, 3)}). {standard
                    ? "Close to a standard split/bonus ratio: check for an unadjusted corporate action."
                    : "Not close to a standard split/bonus ratio (0.5, 0.2, 0.1)."}</li>;
                })}
              </ul>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
