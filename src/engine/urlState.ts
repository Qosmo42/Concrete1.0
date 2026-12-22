import { DEFAULT_PARAMS, DEFAULT_ZONES, type SimParams, type ZoneConfig } from "./seir";

const NUM_KEYS: Array<keyof SimParams> = [
  "N",
  "beta",
  "incubation",
  "infectious",
  "hospPct",
  "los",
  "beds",
  "leadTime",
  "intDay",
  "intEff",
];

export function paramsFromSearch(search: string): SimParams {
  const sp = new URLSearchParams(search);
  const out: SimParams = { ...DEFAULT_PARAMS };
  for (const key of NUM_KEYS) {
    const raw = sp.get(key);
    if (raw !== null && raw !== "") {
      const val = Number(raw);
      if (Number.isFinite(val)) out[key] = val;
    }
  }
  return out;
}

export function zonesFromSearch(search: string): ZoneConfig[] {
  const sp = new URLSearchParams(search);
  const rawW = sp.get("w");
  if (!rawW) return DEFAULT_ZONES.map((z) => ({ ...z }));
  const parts = rawW.split(",").map((s) => Number(s));
  return DEFAULT_ZONES.map((z, idx) => ({
    ...z,
    weight:
      Number.isFinite(parts[idx]) && parts[idx] >= 0 ? parts[idx] : z.weight,
  }));
}

export function stateToSearch(
  params: SimParams,
  zones: ZoneConfig[],
  view: string
): string {
  const sp = new URLSearchParams();
  if (view && view !== "officer") sp.set("view", view);
  for (const key of NUM_KEYS) {
    if (params[key] !== DEFAULT_PARAMS[key]) {
      sp.set(key, String(params[key]));
    }
  }
  const weightsChanged = zones.some((z, i) => z.weight !== DEFAULT_ZONES[i].weight);
  if (weightsChanged) {
    sp.set("w", zones.map((z) => z.weight).join(","));
  }
  const str = sp.toString();
  return str ? `?${str}` : "";
}
