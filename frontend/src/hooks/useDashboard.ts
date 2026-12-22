import { useEffect, useState } from "react";
import { assertDashboard, type Dashboard } from "../types/dashboard";

export type LoadState = { status: "loading" } | { status: "error"; error: string } | { status: "ready"; data: Dashboard };

export const DATA_URL = `${import.meta.env.BASE_URL}data/risk_dashboard.json`;

export async function loadDashboard(url = DATA_URL, fetcher: typeof fetch = fetch): Promise<Dashboard> {
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status}).`);
  return assertDashboard(await res.json());
}

export function useDashboard(url = DATA_URL): LoadState {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  useEffect(() => {
    let live = true;
    loadDashboard(url)
      .then((data) => live && setState({ status: "ready", data }))
      .catch((e: unknown) => live && setState({ status: "error", error: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [url]);
  return state;
}
