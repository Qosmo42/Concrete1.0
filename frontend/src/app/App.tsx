import { useDashboard } from "../hooks/useDashboard";
import { useHashRoute, type Route } from "../hooks/useHashRoute";
import { useTheme } from "../hooks/useTheme";
import { TOKENS } from "../charts/theme";
import { EmptyState } from "../components/ui";
import { Overview } from "../pages/Overview";
import { MarginRisk } from "../pages/MarginRisk";
import { PeerRisk } from "../pages/PeerRisk";
import { Methodology } from "../pages/Methodology";

const NAV: { route: Route; label: string }[] = [
  { route: "overview", label: "Overview" },
  { route: "margin", label: "Margin Risk Monitor" },
  { route: "peer", label: "Peer Risk Map" },
  { route: "methodology", label: "Methodology" },
];

export function App() {
  const state = useDashboard();
  const route = useHashRoute();
  const [mode, toggle] = useTheme();
  const t = TOKENS[mode];
  const base = import.meta.env.BASE_URL;

  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-10 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-2.5">
          <a href="#/overview" className="flex items-center gap-2 text-sm font-semibold text-ink">
            <span aria-hidden className="inline-block h-4 w-4 rounded-[3px] bg-accent" />
            Clearing-House Risk Intelligence
          </a>
          <nav aria-label="Main" className="flex flex-wrap gap-1">
            {NAV.map((n) => (
              <a
                key={n.route}
                href={`#/${n.route}`}
                aria-current={route === n.route ? "page" : undefined}
                className={`rounded-md px-2.5 py-1.5 text-[13px] ${route === n.route ? "bg-accent-soft font-medium text-accent" : "text-muted hover:text-ink"}`}
              >
                {n.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <a href={`${base}risk_committee_note.pdf`} className="rounded-md border border-line px-2.5 py-1 text-xs text-ink hover:bg-surface-2">
              Committee note (PDF)
            </a>
            <button onClick={() => window.print()} className="rounded-md border border-line px-2.5 py-1 text-xs text-ink hover:bg-surface-2">
              Print
            </button>
            <button
              onClick={toggle}
              aria-label={`Switch to ${mode === "light" ? "dark" : "light"} mode`}
              className="rounded-md border border-line px-2.5 py-1 text-xs text-ink hover:bg-surface-2"
            >
              {mode === "light" ? "Dark" : "Light"} mode
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-5 py-6">
        {state.status === "loading" && <EmptyState title="Loading validated risk data…" />}
        {state.status === "error" && (
          <EmptyState title="Risk data could not be loaded">
            {state.error} Run <code>python -m risk_engine.build</code> to regenerate <code>public/data/risk_dashboard.json</code>.
          </EmptyState>
        )}
        {state.status === "ready" && (
          <>
            {route === "overview" && <Overview d={state.data} t={t} />}
            {route === "margin" && <MarginRisk d={state.data} t={t} />}
            {route === "peer" && <PeerRisk d={state.data} t={t} />}
            {route === "methodology" && <Methodology d={state.data} />}
          </>
        )}
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto max-w-[1280px] px-5 py-4 text-xs leading-relaxed text-muted">
          <p>
            This project is an illustrative research prototype using historical equity data. It is not a production
            clearing-house margin methodology, regulatory model or investment recommendation.
          </p>
          {state.status === "ready" && (
            <p className="mt-1">
              Data: {state.data.provenance.data_source}, prices to {state.data.provenance.dashboard_data.last_price_date} (downloaded {state.data.provenance.dashboard_data.downloaded_at_utc?.slice(0, 10) ?? "–"}) ·
              schema {state.data.metadata.schema_version} · generated {state.data.metadata.generated_at_utc.slice(0, 10)} · built on{" "}
              <a className="underline" href="https://github.com/upspal/GARCH-Volatility-Estimation">GARCH-Volatility-Estimation</a> and{" "}
              <a className="underline" href="https://github.com/upspal/K-Means-on-Stocks">K-Means-on-Stocks</a>.
            </p>
          )}
        </div>
      </footer>
    </div>
  );
}
