import { useMemo, useState } from "react";
import type { ChartTokens } from "../charts/theme";
import { tierColor } from "../charts/theme";
import { EChart } from "../charts/EChart";
import { heatmapOption, peerScatterOption, tierBarOption } from "../charts/options";
import { Card, EmptyState, Note, Segmented, Select, Stat, TableWrap, Td, Th } from "../components/ui";
import { PageHeader } from "../components/PageHeader";
import { filterMembers, sortBy, tierPath } from "../lib/filters";
import { frac, num, ticker } from "../lib/format";
import { RULE_SHORT } from "../lib/models";
import type { Dashboard, MemberOut } from "../types/dashboard";

type SortKey = "stock" | "tier" | "volatility" | "mean_return" | "sharpe" | "max_drawdown";

export function PeerRisk({ d, t }: { d: Dashboard; t: ChartTokens }) {
  const p = d.peer;
  const [wName, setWName] = useState(p.windows[p.windows.length - 1].name);
  const w = p.windows.find((x) => x.name === wName)!;
  const pairs = p.tier_migrations.map((m) => `${m.from_window}>${m.to_window}`);
  const [pair, setPair] = useState(pairs[pairs.length - 1]);
  const [migBasis, setMigBasis] = useState<"tier" | "cluster">("tier");
  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "tier", dir: "desc" });
  const [selected, setSelected] = useState<string | null>(null);

  const clusters = useMemo(() => [...w.clusters].sort((a, b) => a.tier - b.tier), [w]);
  const tierLabel = (tier: number) => p.tier_labels[String(tier)] ?? `Tier ${tier}`;

  const barOpt = useMemo(() => tierBarOption(t, clusters.map((c) => ({ tier: c.tier, label: c.tier_label, count: c.stocks }))), [t, clusters]);
  const scatterOpt = useMemo(() => peerScatterOption(t, w.members.map((m) => ({
    stock: ticker(m.stock), x: m.volatility, y: m.mean_return, tier: m.tier, tierLabel: `Tier ${m.tier} · ${tierLabel(m.tier)}`,
  })), selected ? ticker(selected) : null), [t, w, selected]);

  const members = useMemo(() => {
    const f = filterMembers(w, query, tierFilter === "all" ? null : Number(tierFilter));
    return sortBy<MemberOut>(f, (m) => m[sort.key] as number | string, sort.dir);
  }, [w, query, tierFilter, sort]);

  const [from, to] = pair.split(">");
  const mat = (migBasis === "tier" ? p.tier_migrations : p.cluster_migrations).find((m) => m.from_window === from && m.to_window === to)!;
  const stateName = (s: number) => (migBasis === "tier" ? `Tier ${s}` : `Cluster ${s}`);
  const heatOpt = useMemo(() => heatmapOption(t, mat.states.map(stateName), mat.states.map(stateName), mat.counts,
    `Window ${to}`, ""), [t, mat, from, to, migBasis]);
  const moved = mat.counts.reduce((n, row, i) => n + row.reduce((m, c, j) => m + (i === j ? 0 : c), 0), 0);
  const total = mat.counts.flat().reduce((a, b) => a + b, 0);
  const watch = p.watchlists.find((x) => x.from_window === from && x.to_window === to)!;

  const sc = p.sector_comparison.find((x) => x.window === wName)!;
  const clusterTier = Object.fromEntries(w.clusters.map((c) => [String(c.cluster), c.tier]));
  const sectorRows = sc.sectors.map((s) => s.sector);
  const sectorCounts = sc.sectors.map((s) => [1, 2, 3, 4].map((tier) =>
    Object.entries(s.by_cluster).reduce((n, [c, k]) => n + (clusterTier[c] === tier ? k : 0), 0)));
  const sectorOpt = useMemo(() => heatmapOption(t, ["Tier 1", "Tier 2", "Tier 3", "Tier 4"], sectorRows, sectorCounts, "Risk tier", ""),
    [t, wName]);

  const header = (k: SortKey, label: string, right = false) => (
    <Th right={right}>
      <button className="uppercase" onClick={() => setSort((s) => ({ key: k, dir: s.key === k && s.dir === "desc" ? "asc" : "desc" }))}
        aria-label={`Sort by ${label}`}>
        {label}{sort.key === k ? (sort.dir === "desc" ? " ↓" : " ↑") : ""}
      </button>
    </Th>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Peer Risk Map"
        lede={<>Yearly K-means (k = {p.k}) on annualised return, volatility, Sharpe ratio, maximum drawdown and 50/200-day
          moving-average ratio for the NIFTY 50 universe ({p.universe.length} stocks). Cluster ids are arbitrary; clusters are
          mapped to risk tiers by an explicit rule.</>}
      />

      <div className="no-print card flex flex-wrap items-center gap-4 rounded-lg border border-line bg-surface px-4 py-2.5">
        <Select label="Window" value={wName} onChange={(v) => { setWName(v); setSelected(null); }}
          options={p.windows.map((x) => ({ value: x.name, label: x.label }))} />
        <span className="text-xs text-muted">
          The window named {w.name} uses prices from {w.data_first} to {w.data_last}, following the original code's naming.
          {w.partial && <> <strong className="font-medium text-ink">Year to date:</strong> features cover part of a year and are not directly comparable with full-year windows.</>}
          {Number(w.name) > 2024 && <> Windows after 2024 extend the original research to newer data and have no published counterpart.</>}
          {w.excluded.map((x) => <span key={x.ticker}> <strong className="font-medium text-ink">{x.ticker.replace(".NS", "")} excluded:</strong> {x.reason}</span>)}
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Cluster distribution" subtitle={`Stocks per risk tier · window ${w.name}`}>
          <EChart option={barOpt} height={170} label="Bar chart of stock counts per risk tier" />
          <ul className="mt-2 space-y-2 text-xs leading-relaxed text-muted">
            {clusters.map((c) => <li key={c.cluster}><span className="font-medium text-ink">Tier {c.tier} · {c.tier_label}:</span> {c.description}</li>)}
          </ul>
        </Card>
        <Card className="lg:col-span-2" title="Cluster characteristics" subtitle="Equal-weighted averages of member features (annualised; Sharpe without risk-free rate, as in the original)">
          <TableWrap caption="Cluster characteristics">
            <thead><tr><Th>Tier</Th><Th right>Cluster id</Th><Th right>Stocks</Th><Th right>Return</Th><Th right>Volatility</Th><Th right>Sharpe (avg, range)</Th><Th right>Max drawdown</Th><Th right>MA50/200</Th><Th right>Risk score</Th></tr></thead>
            <tbody>
              {clusters.map((c) => (
                <tr key={c.cluster}>
                  <Td className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: tierColor(t, c.tier) }} />Tier {c.tier} · {c.tier_label}</span></Td>
                  <Td right>{c.cluster}</Td><Td right>{c.stocks}</Td><Td right>{frac(c.return_avg)}</Td><Td right>{frac(c.volatility_avg)}</Td>
                  <Td right>{num(c.sharpe_avg)}<span className="block text-[11px] text-muted">{num(c.sharpe_min)} to {num(c.sharpe_max)}</span></Td>
                  <Td right>{frac(c.max_drawdown_avg)}</Td><Td right>{num(c.ma_ratio_avg, 3)}</Td><Td right>{num(c.risk_score)}</Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Note>{p.tier_rule}</Note>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Risk / return map" subtitle={`Each point is a stock · window ${w.name} · colour = risk tier`}>
          <EChart option={scatterOpt} height={340} label="Scatter plot of annualised volatility against annualised return, coloured by risk tier" />
        </Card>
        <Card title="Risk-tier mapping across windows" subtitle="Original cluster id → assigned tier. The same id means different things in different years.">
          <TableWrap caption="Cluster id to tier mapping by window">
            <thead><tr><Th>Window</Th>{[1, 2, 3, 4].map((c) => <Th key={c} right>Cluster {c}</Th>)}</tr></thead>
            <tbody>
              {p.windows.map((x) => (
                <tr key={x.name} className={x.name === wName ? "bg-accent-soft" : ""}>
                  <Td>{x.name}</Td>
                  {[1, 2, 3, 4].map((c) => {
                    const cl = x.clusters.find((y) => y.cluster === c);
                    return <Td key={c} right>{cl ? `Tier ${cl.tier} (${cl.stocks})` : "–"}</Td>;
                  })}
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Note>Tiers rank clusters within each window by the standardised average volatility and drawdown depth of their members; they are relative, not absolute risk ratings. {p.alignment_note}</Note>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Stock-level explorer" subtitle={`${members.length} of ${w.members.length} stocks · select a row for its tier history`}
          actions={<>
            <input type="search" placeholder="Search ticker or sector" aria-label="Search stocks" value={query} onChange={(e) => setQuery(e.target.value)}
              className="rounded-md border border-line bg-surface px-2 py-1 text-[13px] text-ink" />
            <Select label="Tier" value={tierFilter} onChange={setTierFilter}
              options={[{ value: "all", label: "All" }, ...[1, 2, 3, 4].map((x) => ({ value: String(x), label: `Tier ${x}` }))]} />
          </>}>
          {members.length === 0 ? <EmptyState title="No stocks match the filter" /> : (
            <div className="max-h-[420px] overflow-y-auto">
              <TableWrap caption="Stocks in the selected window">
                <thead className="sticky top-0 bg-surface"><tr>{header("stock", "Stock")}<Th>Sector</Th>{header("tier", "Tier", true)}{header("mean_return", "Return", true)}{header("volatility", "Volatility", true)}{header("sharpe", "Sharpe", true)}{header("max_drawdown", "Max DD", true)}</tr></thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.stock} onClick={() => setSelected(m.stock)} aria-selected={selected === m.stock}
                      className={`cursor-pointer hover:bg-surface-2 ${selected === m.stock ? "bg-accent-soft" : ""}`}>
                      <Td>{ticker(m.stock)}</Td><Td className="text-muted">{m.sector ?? "–"}</Td><Td right>{m.tier}</Td>
                      <Td right>{frac(m.mean_return)}</Td><Td right>{frac(m.volatility)}</Td><Td right>{num(m.sharpe)}</Td><Td right>{frac(m.max_drawdown)}</Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </div>
          )}
        </Card>
        <Card title={selected ? `Tier history · ${ticker(selected)}` : "Tier history"} subtitle="Risk tier in each yearly window">
          {!selected ? <EmptyState title="Select a stock">Click a row in the explorer to see how its risk tier changed across windows.</EmptyState> : (
            <TableWrap caption="Tier history">
              <thead><tr><Th>Window</Th><Th right>Tier</Th><Th right>Cluster id</Th></tr></thead>
              <tbody>
                {tierPath(d, selected).map((r) => (
                  <tr key={r.window}><Td>{r.window}</Td>
                    <Td right>{r.tier === null ? "–" : <span className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: tierColor(t, r.tier) }} />{r.tier} · {tierLabel(r.tier)}</span>}</Td>
                    <Td right>{r.cluster ?? "–"}</Td></tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Migration heatmap" subtitle={`${moved} of ${total} stocks changed ${migBasis === "tier" ? "tier" : "aligned cluster"} from window ${from} to ${to}`}
          actions={<>
            <Select label="Windows" value={pair} onChange={setPair} options={pairs.map((x) => ({ value: x, label: x.replace(">", " → ") }))} />
            <Segmented label="Basis" value={migBasis} onChange={setMigBasis} options={[{ value: "tier", label: "Risk tier" }, { value: "cluster", label: "Aligned cluster" }]} />
          </>}>
          <EChart option={heatOpt} height={260} label={`Heatmap of stock migration from window ${from} to ${to}`} />
          <Note>Rows: state in window {from}; columns: state in window {to}. {migBasis === "cluster" ? "Aligned cluster ids are display labels from a Hungarian matching of cluster centroids; they do not change the original results." : "Above the diagonal = moved to a riskier tier."}</Note>
        </Card>
        <Card title={`Watchlist · window ${from} → ${to}`} subtitle={`${watch.items.length} stocks met at least one rule`}>
          {watch.items.length === 0 ? <EmptyState title="No material changes" /> : (
            <div className="max-h-[300px] overflow-y-auto">
              <TableWrap caption="Watchlist">
                <thead className="sticky top-0 bg-surface"><tr><Th>Stock</Th><Th right>Tier</Th><Th right>Volatility</Th><Th right>Max DD</Th><Th>Triggers</Th></tr></thead>
                <tbody>
                  {watch.items.map((x) => (
                    <tr key={x.stock}><Td>{ticker(x.stock)}</Td><Td right>{x.tier_prev} → {x.tier}</Td><Td right>{frac(x.volatility_prev, 0)} → {frac(x.volatility, 0)}</Td>
                      <Td right>{frac(x.max_drawdown, 0)}</Td><Td className="text-xs text-muted">{x.reasons.map((r) => RULE_SHORT[r] ?? p.watchlist_rules[r]).join(" · ")}</Td></tr>
                  ))}
                </tbody>
              </TableWrap>
            </div>
          )}
          <Note>Rules: {Object.values(p.watchlist_rules).join(" · ")}.</Note>
        </Card>
      </div>

      <Card title={`Sector versus cluster diversification · window ${w.name}`} subtitle={p.sector_source}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Adjusted Rand index (sector vs cluster)" value={<span className="num">{num(sc.adjusted_rand_index, 2)}</span>} note="0 = unrelated partitions, 1 = identical" />
          <Stat label="Sectors spanning 2+ clusters" value={<span className="num">{sc.multi_member_sectors_spanning_2plus_clusters} / {sc.multi_member_sectors}</span>} note="multi-stock sectors" />
          <Stat label="Volatility dispersion within group" value={<span className="num">{frac(sc.within_sector_vol_dispersion)} vs {frac(sc.within_cluster_vol_dispersion)}</span>} note="pooled SD: sector vs cluster" />
          <Stat label="Avg pairwise return correlation" value={<span className="num">{num(sc.avg_within_sector_correlation)} vs {num(sc.avg_within_cluster_correlation)}</span>} note="within sector vs within cluster" />
        </div>
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <EChart option={sectorOpt} height={Math.max(240, 26 * sectorRows.length + 60)} label="Heatmap of stock counts by sector and risk tier" />
          <div className="text-[13px] leading-relaxed text-ink">
            <p>In window {w.name}, {sc.multi_member_sectors_spanning_2plus_clusters} of {sc.multi_member_sectors} multi-stock sectors split across
              two or more risk clusters, and the sector and cluster partitions are {sc.adjusted_rand_index < 0.2 ? "almost unrelated" : "only partly related"} (adjusted
              Rand index {num(sc.adjusted_rand_index, 2)}). Volatility varies {sc.within_sector_vol_dispersion > sc.within_cluster_vol_dispersion ? "more" : "less"} within
              sectors ({frac(sc.within_sector_vol_dispersion)} pooled SD) than within clusters ({frac(sc.within_cluster_vol_dispersion)}).</p>
            <p className="mt-2 text-muted">A sector label describes what a company does, not how its shares behave. Two stocks in one sector can have very different
              volatility and drawdowns, and stocks in different sectors can share them, so sector limits alone may not spread exposure across distinct risk profiles.
              Clusters are built from the same risk features they are evaluated on, which flatters the dispersion comparison. Daily-return correlation
              {num(sc.avg_within_sector_correlation) !== "–" && (sc.avg_within_sector_correlation ?? 0) >= (sc.avg_within_cluster_correlation ?? 0)
                ? " is higher within sectors than within clusters, so sectors still capture common co-movement that clusters do not." : " is not higher within sectors."}
              {" "}Spreading exposure across clusters does not remove systemic or market-wide risk: in a stress event correlations tend to rise across all groups.</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
