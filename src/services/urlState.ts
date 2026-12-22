import type { ObservationLens } from "../types";

export interface UrlViewState {
  tx?: number;
  ty?: number;
  tz?: number;
  ox?: number;
  oy?: number;
  oz?: number;
  hour?: number;
  haze?: number;
  lens?: ObservationLens;
  vscale?: number;
  landmark?: string | null;
}

const VALID_LENSES = new Set<ObservationLens>(["sandtable", "axis", "provenance", "metro", "greenway", "geomorph"]);

function numParam(params: URLSearchParams, key: string): number | undefined {
  const raw = params.get(key);
  if (raw === null) return undefined;
  const val = Number(raw);
  return Number.isFinite(val) ? val : undefined;
}

export function parseUrlState(): UrlViewState {
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) return {};
  const params = new URLSearchParams(hash);
  const lensRaw = params.get("lens") as ObservationLens | null;
  const vscale = numParam(params, "vs");
  return {
    tx: numParam(params, "tx"),
    ty: numParam(params, "ty"),
    tz: numParam(params, "tz"),
    ox: numParam(params, "ox"),
    oy: numParam(params, "oy"),
    oz: numParam(params, "oz"),
    hour: numParam(params, "h"),
    haze: numParam(params, "c"),
    lens: lensRaw && VALID_LENSES.has(lensRaw) ? lensRaw : undefined,
    vscale: vscale === 1 || vscale === 2 || vscale === 4 ? vscale : undefined,
    landmark: params.get("lm") || undefined
  };
}

export function writeUrlState(state: Required<Omit<UrlViewState, "landmark">> & { landmark: string | null }): string {
  const params = new URLSearchParams();
  params.set("tx", state.tx.toFixed(2));
  params.set("ty", state.ty.toFixed(2));
  params.set("tz", state.tz.toFixed(2));
  params.set("ox", state.ox.toFixed(2));
  params.set("oy", state.oy.toFixed(2));
  params.set("oz", state.oz.toFixed(2));
  params.set("h", state.hour.toFixed(2));
  params.set("c", state.haze.toFixed(2));
  if (state.lens !== "sandtable") params.set("lens", state.lens);
  if (state.vscale !== 1) params.set("vs", String(state.vscale));
  if (state.landmark) params.set("lm", state.landmark);

  const hash = "#" + params.toString();
  if (window.location.hash !== hash) {
    history.replaceState(null, "", hash);
  }
  return window.location.href;
}

export async function copyShareUrl(url: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fall back to execCommand
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = url;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
