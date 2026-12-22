import type { ReactNode } from "react";
import { Card, TableWrap, Tag, Td, Th } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { num } from "../lib/format";
import type { Dashboard } from "../types/dashboard";

export function ReproductionTable({ d }: { d: Dashboard }) {
  return (
    <>
      <TableWrap caption="Published versus reproduced results">
        <thead><tr><Th>Published result</Th><Th right>Published</Th><Th right>Reproduced</Th><Th right>Difference</Th><Th right>Tolerance</Th><Th>Status</Th></tr></thead>
        <tbody>
          {d.provenance.reproduction.map((r) => (
            <tr key={r.metric}>
              <Td>{r.description}</Td><Td right>{r.published}</Td><Td right>{num(r.reproduced, 4)}</Td>
              <Td right>{r.difference === null ? "–" : (r.difference > 0 ? "+" : "") + r.difference.toFixed(4)}</Td><Td right>±{r.tolerance}</Td>
              <Td><span className={`text-xs font-medium ${r.status === "PASS" ? "text-good" : r.status === "FAIL" ? "text-critical" : "text-warning-ink"}`}>
                {r.status === "PASS" ? "✓ " : r.status === "FAIL" ? "✕ " : "◐ "}{r.status}</span></Td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <p className="mt-3 text-xs leading-relaxed text-muted">{d.provenance.owner_decisions.join(" ")} Tolerance is half a unit in the last published decimal place. Full report: docs/reproduction_report.md.</p>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card title={title}>
      <div className="max-w-none space-y-2 text-[13px] leading-relaxed text-ink [&_code]:rounded [&_code]:bg-surface-2 [&_code]:px-1 [&_code]:text-[12px]">{children}</div>
    </Card>
  );
}

export function Methodology({ d }: { d: Dashboard }) {
  const p = d.peer;
  return (
    <div className="space-y-5">
      <PageHeader title="Methodology" lede={<>How every figure on this dashboard is produced. Models marked <Tag tone="accent">original</Tag> reproduce the source research; <Tag>new</Tag> marks additions made in this project.</>} />

      <Card title="Model specifications">
        <TableWrap caption="Model specifications">
          <thead><tr><Th>Model</Th><Th>Origin</Th><Th>Distribution</Th><Th>Specification</Th><Th>Parameters</Th></tr></thead>
          <tbody>
            {d.model_specs.map((m) => (
              <tr key={m.key}>
                <Td>{m.label}</Td><Td><Tag tone={m.origin === "original" ? "accent" : "neutral"}>{m.origin}</Tag></Td><Td>{m.distribution}</Td>
                <Td className="font-mono text-[12px]">{m.formula}</Td>
                <Td className="text-xs text-muted">{Object.entries(m.parameters).map(([k, v]) => `${k}=${v}`).join(", ")}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="GARCH(1,1) with Student-t errors">
          <p>Returns are daily log returns in percent, <code>r_t = 100·ln(P_t/P_t−1)</code>, from split-, bonus- and dividend-adjusted closes. The model has a constant mean, a GARCH(1,1) variance and standardised Student-t innovations (arch package).</p>
          <p>Out-of-sample forecasts: for each day <i>t</i> from return 501 onwards, the model is re-estimated on the previous 500 returns (refitted daily, warm-started from the previous estimate). The one-day-ahead variance, μ and ν are stored at date <i>t</i>. Nothing on or after <i>t</i> is used, so there is no look-ahead. This gives {d.reporting_period.out_of_sample_days} out-of-sample days per instrument, from {d.margin.oos_start} to {d.margin.oos_end}.</p>
        </Section>
        <Section title="EWMA (RiskMetrics) and historical volatility">
          <p>EWMA: <code>σ²_t = 0.94·σ²_t−1 + 0.06·r²_t−1</code>, zero mean, seeded with the variance of the first 500 returns. Values before the out-of-sample start therefore contain look-ahead through the seed and are never backtested.</p>
          <p>Historical volatility: the sample variance of the previous 21 returns, lagged one day. In the original research it is a forecast benchmark. Its normal-quantile VaR is new here.</p>
          <p>Historical simulation (new): VaR is the empirical 1% / 5% quantile of the previous 500 returns, with linear interpolation.</p>
        </Section>
        <Section title="Value-at-Risk and breaches">
          <p>One-day VaR at 99% and 95%, reported as a positive loss in % of position value. GARCH-t: <code>VaR = −(μ + σ·t_ν⁻¹(q)·√((ν−2)/ν))</code>. Normal models: <code>VaR = −σ·Φ⁻¹(q)</code>.</p>
          <p>A breach is a day on which the realised return is <b>strictly</b> below −VaR. Breach rates use the same {d.reporting_period.out_of_sample_days}-day denominator for every model and instrument.</p>
        </Section>
        <Section title="Kupiec and Christoffersen tests">
          <p><b>Kupiec proportion-of-failures.</b> H0: the breach probability equals 1 − VaR level. The statistic is <code>LR = −2[ln L(p) − ln L(π̂)]</code> ~ χ²(1).</p>
          <p><b>Christoffersen independence.</b> H0: breaches are serially independent (first-order Markov chain). The statistic is an LR ~ χ²(1) on the transition counts n00, n01, n10 and n11.</p>
          <p>A model <b>passes</b> if both p-values exceed 0.05 (the null is not rejected), as in the original research. The joint conditional-coverage test (χ²(2)) is shown for reference only.</p>
        </Section>
        <Section title="Forecast accuracy">
          <p>The next-day squared return is the realised-variance proxy. QLIKE <code>= r²/h − ln(r²/h) − 1</code> excludes zero-return days. The reported "forecast error reduction" is <code>100·(1 − mean QLIKE_GARCH / mean QLIKE_benchmark)</code> per instrument, averaged over instruments. Significance comes from a Diebold-Mariano test with Newey-West variance (lag ⌊T^⅓⌋).</p>
        </Section>
        <Section title="Margin proxy assumptions">
          <p>{d.margin.margin_proxy_definition}</p>
          <p>This is <b>not</b> a clearing-house initial-margin model. A CCP methodology would add portfolio margining and offsets, liquidity and concentration add-ons, stress-period calibration, anti-procyclicality tools (floors, buffers, stressed look-backs), model governance and validation. No regulatory compliance is claimed.</p>
          <p>Procyclicality diagnostics: peak-to-trough ratio, largest 1-, 5- and 20-day relative increases, days with a 5-day rise above 25%, and the correlation of daily changes in the proxy and in the volatility forecast.</p>
        </Section>
        <Section title="K-means peer clustering">
          <p>For each window named Y, prices from 1 January Y−1 to 1 January Y inclusive are used, so the window named 2024 holds 2023 data. The original research covers windows 2020 to 2024. Later windows, up to {d.peer.windows[d.peer.windows.length - 1].label}, apply the same method to newer data; a window whose data ends before its end date is marked year to date. Simple daily returns give five features per stock: annualised mean return (×252), annualised volatility (×√252), Sharpe ratio (return/volatility, no risk-free rate), maximum drawdown and the final 50/200-day moving-average ratio.</p>
          <p>Features are min-max scaled to [1, 10]. Then scikit-learn K-means is run with k = {p.k}, random_state = 42 and n_init = 10, unchanged from the original. Cluster statistics are equal-weighted member averages. Data variant: {d.provenance.kmeans_variant_note}</p>
        </Section>
        <Section title="Risk-tier interpretation">
          <p>{p.tier_rule} Labels: {Object.entries(p.tier_labels).map(([k, v]) => `Tier ${k} = ${v}`).join("; ")}.</p>
          <p>Tiers are relative to each window's universe. Returns, Sharpe and the MA ratio do not enter the tier, so a high-Sharpe cluster can be Tier 1. {p.alignment_note}</p>
          <p>The watchlist compares consecutive windows: {Object.values(p.watchlist_rules).join("; ")}.</p>
        </Section>
      </div>

      <Card title="Reproduction of the original research">
        <ReproductionTable d={d} />
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Limitations">
          <ul className="list-disc space-y-1.5 pl-5 text-[13px] leading-relaxed text-ink">
            {d.limitations.map((l) => <li key={l}>{l}</li>)}
          </ul>
        </Card>
        <Card title="Provenance and attribution">
          <ul className="space-y-3 text-[13px] leading-relaxed text-ink">
            {d.provenance.sources.map((s) => (
              <li key={s.name}>
                <a className="font-medium text-accent underline" href={s.url}>{s.name}</a> <span className="text-muted">@ {s.commit.slice(0, 7)}</span>
                <div className="text-xs text-muted">{s.role}. {s.licence}.</div>
              </li>
            ))}
            <li className="text-xs text-muted">
              Prices: {d.provenance.data_source}. Dashboard data: {d.provenance.dashboard_data.description} Prices to {d.provenance.dashboard_data.last_price_date}, downloaded {d.provenance.dashboard_data.downloaded_at_utc ?? "–"} (yfinance {d.provenance.dashboard_data.yfinance_version ?? "–"}).
              {" "}Reproduction data: frozen snapshot downloaded {d.provenance.data_downloaded_at_utc ?? "–"} (yfinance {d.provenance.yfinance_version ?? "–"}).
              {d.provenance.dashboard_data.corporate_action_breaks.map((b) => <span key={b.ticker}> Corporate action: {b.ticker} from {b.from_date}. {b.note}</span>)}
              Margin instruments: {Object.entries(d.provenance.garch_tickers).map(([k, v]) => `${k} (${v})`).join(", ")}.
              {d.provenance.kmeans_failed_downloads.length > 0 && <> Not served by Yahoo at download time: {d.provenance.kmeans_failed_downloads.join(", ")} (restored via its successor ticker, see the reproduction report).</>}
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
