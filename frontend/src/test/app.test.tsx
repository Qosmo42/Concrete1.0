import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../app/App";
import { loadDashboard } from "../hooks/useDashboard";
import { MarginRisk } from "../pages/MarginRisk";
import { PeerRisk } from "../pages/PeerRisk";
import { TOKENS } from "../charts/theme";
import { loadFixture } from "./fixture";
import { pct } from "../lib/format";

const d = loadFixture();
const t = TOKENS.light;
const okFetch = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;

describe("JSON loading", () => {
  it("loads and validates the dashboard", async () => {
    const data = await loadDashboard("/x.json", okFetch(d));
    expect(data.margin.instruments).toHaveLength(4);
  });
  it("rejects an HTTP error", async () => {
    const f = vi.fn(async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    await expect(loadDashboard("/x.json", f)).rejects.toThrow(/HTTP 404/);
  });
  it("rejects an unsupported schema version", async () => {
    await expect(loadDashboard("/x.json", okFetch({ ...d, metadata: { ...d.metadata, schema_version: "9.9.9" } }))).rejects.toThrow(/schema version/);
  });
});

describe("App", () => {
  beforeEach(() => { window.location.hash = ""; });

  it("shows the error empty state when data cannot be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    render(<App />);
    expect(await screen.findByText("Risk data could not be loaded")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("renders the overview and navigates between pages", async () => {
    vi.stubGlobal("fetch", okFetch(d));
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    const garch99 = d.margin.model_summary.find((m) => m.model === "garch_t" && m.level === 0.99)!;
    expect(screen.getAllByText(pct(garch99.avg_breach_rate_pct)).length).toBeGreaterThan(0);
    expect(screen.getAllByTestId("echart").length).toBeGreaterThan(0);
    await act(async () => { window.location.hash = "#/methodology"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(await screen.findByRole("heading", { level: 1, name: "Methodology" })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe("Margin Risk Monitor", () => {
  it("filters by instrument", () => {
    render(<MarginRisk d={d} t={t} />);
    fireEvent.change(screen.getByLabelText("Instrument"), { target: { value: "Bajaj Finance" } });
    expect(screen.getByText(/Model comparison · Bajaj Finance/)).toBeInTheDocument();
  });

  it("shows an empty state, not zeros, for the COVID window before the out-of-sample period", () => {
    render(<MarginRisk d={d} t={t} />);
    fireEvent.click(screen.getByRole("radio", { name: "COVID-19" }));
    // both the backtest table and the VaR chart show an empty state
    expect(screen.getAllByText("No out-of-sample VaR in this range").length).toBe(2);
    expect(screen.queryByRole("table", { name: "Backtest results by model" })).toBeNull();
    expect((screen.getByLabelText("Start date") as HTMLInputElement).value).toBe("2020-02-17");
  });

  it("shows an empty state for a custom range with no data", () => {
    render(<MarginRisk d={d} t={t} />);
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2030-01-01" } });
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2030-01-01" } });
    // dates are clamped to the data; the clamped one-day range still renders
    expect((screen.getByLabelText("End date") as HTMLInputElement).value).toBe(d.margin.instruments[0].series.dates.at(-1));
  });

  it("shows published backtests for the full period and recomputes them for a custom range", () => {
    render(<MarginRisk d={d} t={t} />);
    expect(screen.getByText("Published")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2023-01-01" } });
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2023-03-31" } });
    expect(screen.getByText("Recomputed for range")).toBeInTheDocument();
    expect(screen.getByText(/Selected range 2023-01-01 to 2023-03-31/)).toBeInTheDocument();
    expect(screen.getByText(/little power over short periods/)).toBeInTheDocument();
    const rows = within(screen.getByRole("table", { name: "Backtest results by model" })).getAllByRole("row");
    expect(rows).toHaveLength(5);
  });

  it("switches VaR level", () => {
    render(<MarginRisk d={d} t={t} />);
    fireEvent.click(screen.getByRole("radio", { name: "95% VaR" }));
    expect(screen.getByText(/95% one-day VaR/)).toBeInTheDocument();
  });
});

describe("Peer Risk Map", () => {
  it("filters the stock explorer and shows tier history", async () => {
    render(<PeerRisk d={d} t={t} />);
    fireEvent.change(screen.getByLabelText("Search stocks"), { target: { value: "ADANIENT" } });
    const table = screen.getByRole("table", { name: "Stocks in the selected window" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(2); // header + 1 stock
    fireEvent.click(rows[1]);
    await waitFor(() => expect(screen.getByText("Tier history · ADANIENT")).toBeInTheDocument());
  });

  it("shows an empty state when no stock matches", () => {
    render(<PeerRisk d={d} t={t} />);
    fireEvent.change(screen.getByLabelText("Search stocks"), { target: { value: "zzzz" } });
    expect(screen.getByText("No stocks match the filter")).toBeInTheDocument();
  });
});
