export const API = (process.env.NEXT_PUBLIC_ARGUS_API ?? "http://localhost:8000").replace(/\/$/, "");
export const WS_URL = API.replace(/^http/, "ws") + "/ws/stream";

export type Decision = "approve" | "review" | "block";

export interface Reason {
  feature: string;
  value: number | string | null;
  impact: number;
  text: string;
}

export interface Txn {
  txn_id: string;
  ts: number;
  time: string;
  customer_id: string;
  channel: "in_store" | "online" | "transfer";
  category: string;
  amount: number;
  merchant_id: string | null;
  payee_id: string | null;
  device_id: string | null;
  ip_country: string | null;
  lat: number | null;
  lon: number | null;
  risk: number;
  decision: Decision;
  reasons: Reason[];
  flags?: { payee_new: number | null; cop_result: string; device_new: boolean; ip_foreign: boolean };
  label?: { is_fraud: number; fraud_type: string | null };
  features?: Record<string, number | string | null>;
}

export interface Summary {
  sim_time: string;
  speed: number;
  tps: number;
  totals: { txns: number; approve: number; review: number; block: number };
  window_hours: number;
  labelled: number;
  fraud_seen: number;
  fraud_caught: number;
  recall: number | null;
  fraud_amount_prevented: number;
  fraud_amount_missed: number;
  alert_precision: number | null;
  legit_blocked: number;
  by_type: Record<string, { n: number; caught: number }>;
  thresholds: { review: number; block: number };
  attacks: { type: string; victims: number; sim_time: string; novel: boolean }[];
}

export interface DriftReport {
  window: number;
  score_psi: number | null;
  score_status: string;
  features: { feature: string; psi: number | null; status: string }[];
  conformal: { target_fraud_coverage: number; live_fraud_coverage: number | null; n_fraud: number; status: string };
}

export interface PolicyReport {
  fraud_caught_rate: number;
  fraud_amount_caught_rate: number;
  review_rate: number;
  block_rate: number;
  legit_blocked_rate: number;
  alert_precision: number;
  cost: { fraud_loss: number; review_cost: number; friction_cost: number; total: number };
  by_type: Record<string, number>;
}

export interface Metrics {
  data: Record<string, { rows: number; fraud: number; days: number[] }>;
  model: { roc_auc: number; pr_auc: number; recall_at_1pct_fpr: number; recall_at_0_1pct_fpr: number; brier: number; n_trees: number };
  rules_baseline: PolicyReport;
  argus_policy: PolicyReport;
  approve_all: { cost: PolicyReport["cost"] };
  conformal: { alpha_fraud: number; alpha_legit: number; t_review: number; t_block: number;
    test_fraud_auto_approved: number; test_legit_auto_blocked: number };
  curves: { pr: { recall: number; precision: number }[]; roc: { fpr: number; tpr: number }[];
    calibration: { predicted: number; observed: number; n: number }[] };
  feature_importance: { feature: string; gain: number }[];
  real?: RealBenchmark;
}

type Ranking = { roc_auc: number; pr_auc: number; recall_at_1pct_fpr: number; recall_at_0_1pct_fpr: number };
type RealPolicy = { fraud_caught_rate: number; fraud_amount_caught_rate: number; review_rate: number; block_rate: number;
  alert_precision: number; fraud_auto_approved: number; legit_auto_blocked: number;
  cost: { fraud_loss: number; review_cost: number; friction_cost: number; total: number } };
export interface RealBenchmark {
  dataset: { name: string; payments: number; fraud: number; hours: number; currency: string; features: string;
    splits: Record<string, { rows: number; fraud: number; hours: number[] }> };
  argus: Ranking & { brier: number; n_trees: number };
  logistic_regression: Ranking;
  bootstrap_vs_logistic_regression: Record<"pr_auc" | "recall_at_1pct_fpr",
    { mean: number; ci95: [number, number]; p_argus_better: number; n: number }>;
  policy: Record<"argus_cost_optimal" | "logistic_regression_cost_optimal" | "argus_conformal"
    | "logistic_regression_same_flag_rate" | "approve_all", RealPolicy>;
  conformal: { alpha_fraud: number; alpha_legit: number; t_review: number; t_block: number; calib_fraud: number };
}

/* ---- Snapshot fallback ------------------------------------------------------------------
   The free API host sleeps after 15 idle minutes and needs about a minute to wake. While it
   does, every read falls back to a real recording of the live system (public/snapshot, made by
   scripts/snapshot.py), and the shell says so. The first successful live read switches back. */

type Listener = () => void;
let snapshotAt: string | null = null;
const listeners = new Set<Listener>();
const setSnapshot = (at: string | null) => {
  if (at === snapshotAt) return;
  snapshotAt = at;
  listeners.forEach((l) => l());
};
export const snapshotStore = {
  subscribe: (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; },
  get: () => snapshotAt,
  getServer: () => null,
};

const snapCache = new Map<string, Promise<unknown>>();
export function loadSnapshot<T>(file: string): Promise<T> {
  if (!snapCache.has(file)) {
    snapCache.set(file, fetch(`/snapshot/${file}`).then((r) => {
      if (!r.ok) throw new Error(`snapshot ${file} ${r.status}`);
      return r.json();
    }).catch((e) => { snapCache.delete(file); throw e; }));
  }
  return snapCache.get(file) as Promise<T>;
}

/** Where a live GET path lives in the recording, or null when it has no recorded twin. */
async function fromSnapshot(path: string): Promise<unknown> {
  const [route, query = ""] = path.split("?");
  const q = new URLSearchParams(query);
  const meta = await loadSnapshot<{ taken_at: string }>("meta.json");
  let out: unknown;
  if (route === "/api/metrics") out = await loadSnapshot("metrics.json");
  else if (route === "/api/live/summary") out = await loadSnapshot("summary.json");
  else if (route === "/api/drift") out = await loadSnapshot("drift.json");
  else if (route === "/api/customers/sample") out = await loadSnapshot("customers.json");
  else if (route === "/api/live/recent") {
    const rows = await loadSnapshot<Txn[]>(q.get("alerts_only") === "true" ? "alerts.json" : "recent.json");
    out = rows.slice(0, Number(q.get("limit") ?? 50));
  } else if (route.startsWith("/api/txn/")) {
    const all = await loadSnapshot<Record<string, Txn>>("txns.json");
    out = all[decodeURIComponent(route.slice("/api/txn/".length))];
    if (!out) throw new Error("not in the recording");
  } else throw new Error("no recording for " + route);
  setSnapshot(meta.taken_at);
  return out;
}

const LIVE_TIMEOUT_MS = 6000;

export async function getJSON<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LIVE_TIMEOUT_MS);
  try {
    const r = await fetch(API + path, { cache: "no-store", signal: ctl.signal, ...init });
    if (!r.ok) {
      let msg = `${r.status}`;
      try { msg = (await r.json()).detail ?? msg; } catch {}
      // A 404 from a healthy server is an answer, not an outage.
      if (r.status < 500) { setSnapshot(null); throw Object.assign(new Error(msg), { answered: true }); }
      throw new Error(msg);
    }
    const body = (await r.json()) as T;
    setSnapshot(null);
    return body;
  } catch (e) {
    if ((e as { answered?: boolean }).answered || method !== "GET" || path === "/api/health") throw e;
    return (await fromSnapshot(path)) as T;
  } finally {
    clearTimeout(timer);
  }
}

export const postJSON = <T,>(path: string, body: unknown) =>
  getJSON<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
