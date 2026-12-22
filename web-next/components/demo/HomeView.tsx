import type { BackendKind, DemoPreset, DemoResponse, MetaResponse, OpenedTrip } from "@/lib/types";
import { CreateTripForm } from "./CreateTripForm";

interface HomeViewProps {
  meta: MetaResponse | null;
  demo: DemoResponse | null;
  backend: BackendKind;
  loading: boolean;
  loadError: string | null;
  openingId: string | null;
  openError: string | null;
  onOpenPreset: (preset: DemoPreset) => void;
  onRetry: () => void;
  onCreated: (trip: OpenedTrip) => void;
  onHonesty: () => void;
}

export function HomeView({
  meta,
  demo,
  backend,
  loading,
  loadError,
  openingId,
  openError,
  onOpenPreset,
  onRetry,
  onCreated,
  onHonesty,
}: HomeViewProps) {
  const presets = demo?.presets ?? [];

  return (
    <div className="home">
      <section className="hero card" aria-labelledby="hero-title">
        <p className="eyebrow">Fog Mode · connection safety for two-leg winter journeys</p>
        <h1 id="hero-title" className="hero__title">
          You're taking two trains home and your first train is running late.
        </h1>
        <p className="hero__lead">
          Fog Mode tells you whether you'll make the connection in winter fog — before you sprint — shows the next
          trains you can still catch, and says honestly when it doesn't know yet.
        </p>
        <ol className="steps" aria-label="How Fog Mode works">
          <li>
            <span className="steps__num" aria-hidden="true">
              1
            </span>
            <span>Enter both legs</span>
          </li>
          <li>
            <span className="steps__num" aria-hidden="true">
              2
            </span>
            <span>We watch patchy updates</span>
          </li>
          <li>
            <span className="steps__num" aria-hidden="true">
              3
            </span>
            <span>Get a heads-up and your next service</span>
          </li>
        </ol>
      </section>

      <section className="section" aria-labelledby="presets-title">
        <div className="section__head">
          <h2 id="presets-title" className="section__title">
            Try a trip
          </h2>
          <p className="section__sub">No sign-in. Tap a trip to watch the decision update tick by tick.</p>
        </div>

        {backend === "mock" && !loading && (
          <p className="mode-note">
            Offline demo fixtures — the Fog Mode API isn’t connected, so these presets replay from embedded data. Same
            engine rules, simulated inputs.
          </p>
        )}

        {loadError && (
          <div className="alert" role="alert">
            <p>{loadError}</p>
            <button type="button" className="secondary-button" onClick={onRetry}>
              Try again
            </button>
          </div>
        )}

        {openError && (
          <p className="alert" role="alert">
            {openError}
          </p>
        )}

        {loading && (
          <p className="muted" role="status">
            Loading trips…
          </p>
        )}

        {!loading && presets.length > 0 && (
          <ul className="preset-list">
            {presets.map((preset) => {
              const isOpening = openingId === preset.id;
              const hint =
                preset.dataAgeHint ?? (preset.tripId ? "Opens the latest decision" : "Replay of recorded decisions");
              return (
                <li key={preset.id}>
                  <button
                    type="button"
                    className="preset-card"
                    onClick={() => onOpenPreset(preset)}
                    disabled={openingId !== null}
                    aria-busy={isOpening}
                  >
                    <span className="preset-card__top">
                      <span className="preset-card__title">{preset.title}</span>
                      {preset.tag && <span className="tag">{preset.tag}</span>}
                    </span>
                    <span className="preset-card__blurb">{preset.blurb}</span>
                    <span className="preset-card__meta">
                      <span className="preset-card__hint">{isOpening ? "Opening…" : hint}</span>
                      <span className="preset-card__cta" aria-hidden="true">
                        Open →
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {!loading && !loadError && presets.length === 0 && (
          <p className="muted">No demo presets were returned. Try again in a moment.</p>
        )}
      </section>

      <CreateTripForm backend={backend} onCreated={onCreated} />

      {meta && (
        <p className="season-line">
          Fog protocol window: <strong>{meta.fogSeason}</strong> · region {meta.region} · decision aid, not a
          guarantee.{" "}
          <button type="button" className="inline-link-button" onClick={onHonesty}>
            Honesty table
          </button>
        </p>
      )}
    </div>
  );
}
