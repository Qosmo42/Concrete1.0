import { useMemo } from "react";
import type { ChartTokens } from "../charts/theme";
import { EChart } from "../charts/EChart";
import { lineChartOption, tierBarOption } from "../charts/options";
import { Card, Note, PassFail, Stat, TableWrap, Tag, Td, Th } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { backtestFor, rangeIndices, slice } from "../lib/filters";
import { frac, num, pct, pval, ticker } from "../lib/format";
import { MODEL_KEYS, MODEL_LABEL, MODEL_ORIGIN, RULE_SHORT } from "../lib/models";
import type { Dashboard } from "../types/dashboard";
import { ReproductionTable } from "./Methodology";

export function Overview({ d, t }: { d: Dashboard; t: ChartTokens }) {
  const m = d.margin;
  const s99 = (k: string) => m.model_summary.find((s) => s.model === k && s.level === 0.99)!;
  const g = s99("garch_t");
  const e = s99("ewma");
  const n = m.instruments.length;
  const latestW = d.peer.windows[d.peer.windows.length - 1];
  const watch = d.peer.watchlists[d.peer.watchlists.length - 1];

  const marginOpt = useMemo(() => {
    const dates = m.instruments[0].series.dates;
    const idx = rangeIndices(dates, { start: m.oos_start, end: m.oos_end });
    return lineChartOption(t, slice(dates, idx),
      m.instruments.map((inst, i) => ({ name: inst.name, data: slice(inst.series.margin_pct.garch_t, idx), color: t.series[i], width: 1.2 })),
      "% of position");
  }, [m, t]);

  const tierOpt = useMemo(() => tierBarOption(t, [...latestW.clusters].sort((a, b) => a.tier - b.tier)
    .map((c) => ({ tier: c.tier, label: c.tier_label, count: c.stocks }))), [latestW, t]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Overview"
        lede={<>Backtested one-day VaR for four NSE large caps, an illustrative VaR-derived margin proxy, and yearly
          peer-risk clustering of the NIFTY 50 universe. All figures are computed in Python and validated before display.</>}
        meta={<>Reporting period<br /><span className="num font-medium text-ink">{d.reporting_period.start} – {d.reporting_period.end}</span><br />
          {d.reporting_period.out_of_sample_days} out-of-sample trading days</>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="GARCH-t 99% breach rate" value={<span className="num">{pct(g.avg_breach_rate_pct)}</span>} note="1.00% expected · average of 4" />
        <Stat label="EWMA 99% breach rate" value={<span className="num">{pct(e.avg_breach_rate_pct)}</span>} note="normal quantile under-covers" />
        <Stat label="Pass Kupiec + Christoffersen" value={<span className="num">{g.pass_both}/{n} vs {e.pass_both}/{n}</span>} note="GARCH-t vs EWMA, 99% VaR" />
        <Stat label="QLIKE loss reduction" value={<span className="num">{pct(m.avg_qlike_gain_vs_hist21_pct, 1)}</span>} note="GARCH-t vs 21-day historical vol" />
        <Stat label="Peer watchlist" value={<span className="num">{watch.items.length}</span>} note={`window ${watch.to_window} vs ${watch.from_window}`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Margin-proxy movement (GARCH-t)"
          subtitle="Illustrative proxy: 99% one-day VaR × √2 (2-day margin period of risk), % of position value. Not an initial-margin requirement.">
          <EChart option={marginOpt} height={280} label="Line chart of the GARCH-t margin proxy for four instruments over the out-of-sample period" />
          <TableWrap caption="Margin proxy summary">
            <thead><tr><Th>Instrument</Th><Th right>Latest</Th><Th right>Peak</Th><Th right>Trough</Th><Th right>Peak/trough</Th><Th right>Max 5-day rise</Th></tr></thead>
            <tbody>
              {m.instruments.map((i) => {
                const mm = i.margin_metrics.garch_t;
                return (
                  <tr key={i.name}>
                    <Td>{i.name}</Td><Td right>{pct(mm.end_pct)}</Td><Td right>{pct(mm.peak_pct)}</Td><Td right>{pct(mm.trough_pct)}</Td>
                    <Td right>{num(mm.peak_to_trough, 1)}×</Td><Td right>{frac(mm.max_5d_increase, 0)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        </Card>

        <Card title={`Cluster distribution · window ${latestW.name}`} subtitle={`Data ${latestW.data_first} to ${latestW.data_last}; tiers rank risk within the window`}>
          <EChart option={tierOpt} height={180} label="Bar chart of stock counts per peer-risk tier in the latest window" />
          <TableWrap caption="Clusters in the latest window">
            <thead><tr><Th>Tier</Th><Th right>Stocks</Th><Th right>Avg vol</Th><Th right>Avg Sharpe</Th></tr></thead>
            <tbody>
              {[...latestW.clusters].sort((a, b) => a.tier - b.tier).map((c) => (
                <tr key={c.cluster}><Td className="whitespace-nowrap">Tier {c.tier} · {c.tier_label}</Td><Td right>{c.stocks}</Td><Td right>{frac(c.volatility_avg)}</Td><Td right>{num(c.sharpe_avg)}</Td></tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Model performance" subtitle="Averages over the four instruments; pass = Kupiec and Christoffersen p > 0.05">
          <TableWrap caption="Model performance summary">
            <thead><tr><Th>Model</Th><Th>Origin</Th><Th right>99% breach rate</Th><Th right>99% pass</Th><Th right>95% breach rate</Th><Th right>95% pass</Th></tr></thead>
            <tbody>
              {MODEL_KEYS.map((k) => {
                const a = m.model_summary.find((s) => s.model === k && s.level === 0.99)!;
                const b = m.model_summary.find((s) => s.model === k && s.level === 0.95)!;
                return (
                  <tr key={k}>
                    <Td>{MODEL_LABEL[k]}</Td><Td><Tag tone={MODEL_ORIGIN[k] === "original" ? "accent" : "neutral"}>{MODEL_ORIGIN[k]}</Tag></Td>
                    <Td right>{pct(a.avg_breach_rate_pct)}</Td><Td right>{a.pass_both}/{a.instruments}</Td>
                    <Td right>{pct(b.avg_breach_rate_pct)}</Td><Td right>{b.pass_both}/{b.instruments}</Td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
          <Note>Expected breach rates: 1.00% at 99%, 5.00% at 95%. "new" models are additions in this project, not part of the original research.</Note>
        </Card>

        <Card title="Backtesting summary · 99% VaR" subtitle="Kupiec: H0 breach probability = 1%. Christoffersen: H0 breaches are independent.">
          <TableWrap caption="Backtest summary by instrument">
            <thead><tr><Th>Instrument</Th><Th>Model</Th><Th right>Breaches</Th><Th>Kupiec</Th><Th>Christoffersen</Th></tr></thead>
            <tbody>
              {m.instruments.flatMap((i) => (["garch_t", "ewma"] as const).map((k) => {
                const b = backtestFor(i, k, 0.99)!;
                return (
                  <tr key={i.name + k}>
                    <Td>{k === "garch_t" ? i.name : ""}</Td><Td>{MODEL_LABEL[k]}</Td>
                    <Td right>{b.breaches} <span className="text-muted">({pct(b.breach_rate_pct)})</span></Td>
                    <Td><PassFail passed={b.kupiec.passed} p={pval(b.kupiec.p_value)} /></Td>
                    <Td><PassFail passed={b.christoffersen.passed} p={pval(b.christoffersen.p_value)} /></Td>
                  </tr>
                );
              }))}
            </tbody>
          </TableWrap>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Risk committee observations" subtitle="Generated by deterministic rules from the analytical outputs">
          <ol className="space-y-4">
            {d.committee.observations.map((o, i) => (
              <li key={o.key}>
                <div className="text-[13px] font-semibold text-ink">{i + 1}. {o.title}</div>
                <p className="mt-1 text-[13px] leading-relaxed text-ink">{o.statement}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted"><span className="font-medium text-ink">Consideration:</span> {o.consideration}</p>
              </li>
            ))}
          </ol>
        </Card>
        <Card title={`Watchlist · window ${watch.to_window} vs ${watch.from_window}`} subtitle="Material changes in peer-risk characteristics">
          <TableWrap caption="Watchlist">
            <thead><tr><Th>Stock</Th><Th right>Tier</Th><Th right>Volatility</Th><Th right>Max DD</Th><Th>Triggers</Th></tr></thead>
            <tbody>
              {watch.items.slice(0, 8).map((w) => (
                <tr key={w.stock}>
                  <Td>{ticker(w.stock)}</Td><Td right>{w.tier_prev} → {w.tier}</Td>
                  <Td right>{frac(w.volatility_prev, 0)} → {frac(w.volatility, 0)}</Td><Td right>{frac(w.max_drawdown, 0)}</Td>
                  <Td className="text-xs text-muted">{w.reasons.map((r) => RULE_SHORT[r] ?? d.peer.watchlist_rules[r]).join(" · ")}</Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          {watch.items.length > 8 && <Note>{watch.items.length - 8} more on the Peer Risk Map.</Note>}
        </Card>
      </div>

      <Card title="Reproduction of the original research" subtitle="Published results recomputed from the original code and data snapshot">
        <ReproductionTable d={d} />
      </Card>
    </div>
  );
}
