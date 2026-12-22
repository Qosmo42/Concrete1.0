import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { BasisChip } from "@/components/demo/BasisChip";
import { NextServicesCard } from "@/components/demo/NextServicesCard";
import { SourcesCard } from "@/components/demo/SourcesCard";
import { WhyCard } from "@/components/demo/WhyCard";
import { SCENARIO_HONESTY_NEEDLES, getScenarioNarrative, honestyRowsFor } from "@/lib/content";
import { LABEL_META, STATE_META, formatCompactDuration, isProvenanceLabel } from "@/lib/format";
import {
  SCENARIO_IDS,
  buildScenarioView,
  demoPresetPath,
  getScenarioNeighbours,
  scenarioOrdinal,
  scenarioPath,
} from "@/lib/scenarios";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";

interface ScenarioPageProps {
  params: Promise<{ id: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return SCENARIO_IDS.map((id) => ({ id }));
}

const DESCRIPTION_SUFFIX = " Tick-by-tick states, probabilities and the arithmetic behind each decision.";

export async function generateMetadata({ params }: ScenarioPageProps): Promise<Metadata> {
  const { id } = await params;
  const view = buildScenarioView(id);
  if (!view) return {};
  const { summary } = view;
  const description =
    summary.blurb.length + DESCRIPTION_SUFFIX.length <= 165 ? `${summary.blurb}${DESCRIPTION_SUFFIX}` : summary.blurb;
  return pageMetadata({
    title: `${summary.title} — scenario`,
    description,
    path: scenarioPath(id),
  });
}

function marginText(margin: string | number): string {
  if (typeof margin === "number") {
    if (!Number.isFinite(margin)) return String(margin);
    return `${margin > 0 ? "+" : ""}${margin}`;
  }
  return String(margin);
}

function legLabel(trainNo?: string, name?: string): string {
  return [trainNo, name].filter(Boolean).join(" ") || "Train";
}

function StateTag({ state }: { state: keyof typeof STATE_META }) {
  const meta = STATE_META[state] ?? STATE_META.UNKNOWN;
  return (
    <span className={`state-tag tone-${meta.tone}${meta.tone === "unknown" ? " state-tag--unknown" : ""}`}>
      <span className="state-tag__icon" aria-hidden="true">
        {meta.icon}
      </span>
      {meta.word}
    </span>
  );
}

export default async function ScenarioPage({ params }: ScenarioPageProps) {
  const { id } = await params;
  const view = buildScenarioView(id);
  const narrative = getScenarioNarrative(id);
  if (!view || !narrative) notFound();

  const { summary, ticks, final, turningPoints } = view;
  const decision = final.decision;
  const trip = decision.trip;
  const legs = trip?.legs ?? [];
  const leg1 = legs[0];
  const leg2 = legs[1];
  const feedAge = decision.parts.staleSec;
  const tickCount = ticks.length;
  const rawLabel = decision.provenance?.label;
  const label = isProvenanceLabel(rawLabel) ? rawLabel : "SIMULATED";
  const labelMeta = LABEL_META[label];

  // Consecutive duplicates collapse: e.g. SAFE → WATCH → AT_RISK → MISSED.
  const stateArc = ticks
    .map((tick) => tick.decision.state)
    .filter((state, index, all) => index === 0 || all[index - 1] !== state)
    .map((state) => STATE_META[state]?.word ?? state)
    .join(" → ");

  const walkMin = trip?.walkSec != null ? Math.round(trip.walkSec / 60) : null;
  const platformLabel =
    trip?.changePlatform != null
      ? `PF ${trip.changePlatform}${trip.changePlatformTentative ? "*" : ""}`
      : "platform not reported";

  const neighbours = getScenarioNeighbours(id);
  const ordinal = scenarioOrdinal(id);
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Scenarios", path: "/scenarios/" },
    { name: summary.title, path: scenarioPath(id) },
  ];
  const honesty = honestyRowsFor(SCENARIO_HONESTY_NEEDLES);

  return (
    <main className="page-main" id="main">
      <JsonLd data={breadcrumbJsonLd(crumbs)} />

      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <ol>
          <li>
            <Link href="/">Home</Link>
          </li>
          <li>
            <Link href="/scenarios/">Scenarios</Link>
          </li>
          <li>
            <span aria-current="page">{summary.title}</span>
          </li>
        </ol>
      </nav>

      <header className="card page-card scenario-head">
        <p className="eyebrow">
          Scenario {ordinal} of {SCENARIO_IDS.length} · {label} {labelMeta.icon}
        </p>
        <h1 className="page-title">{summary.title}</h1>
        <p className="page-lead">{narrative.headline}</p>
        <p className="trip-sub">{narrative.route}</p>
        <div className="scenario-head__meta">
          <span
            className={`mode-badge mode-badge--${label.toLowerCase()}`}
            title={labelMeta.title}
          >
            <span aria-hidden="true">{labelMeta.icon}</span> {label}
          </span>
          {summary.tag && <span className="tag">{summary.tag}</span>}
          {ticks.some((tick) => tick.row.stale) && <span className="tag">stale feed</span>}
          <span className="chip">{tickCount} updates</span>
          <span className="chip chip--date">
            {ticks[0].row.timeLabel} → {final.row.timeLabel}
          </span>
        </div>
        <div className="cta-row">
          <Link className="primary-button" href={demoPresetPath(id)}>
            Open this scenario in the demo →
          </Link>
          <Link className="secondary-button" href="/scenarios/">
            All scenarios
          </Link>
        </div>
      </header>

      <section className="card page-card" aria-labelledby="facts-title">
        <div className="section__head">
          <h2 id="facts-title" className="section__title">
            The trip at a glance
          </h2>
          <p className="section__sub">Everything below comes from the fixture&rsquo;s final decision snapshot.</p>
        </div>
        <dl className="fact-grid">
          <div className="fact">
            <dt>First leg</dt>
            <dd>
              <span className="fact__value">{leg1 ? legLabel(leg1.trainNo, leg1.name) : "—"}</span>
              <span className="fact__note">
                {leg1
                  ? `${leg1.from} ${leg1.departureTime ?? ""} → ${leg1.to} ${leg1.arrivalTime ?? ""} (scheduled)`.replace(/\s+/g, " ")
                  : "—"}
              </span>
            </dd>
          </div>
          <div className="fact">
            <dt>Second leg</dt>
            <dd>
              <span className="fact__value">{leg2 ? legLabel(leg2.trainNo, leg2.name) : "—"}</span>
              <span className="fact__note">
                {leg2
                  ? `${leg2.from} ${leg2.departureTime ?? ""} → ${leg2.to} (scheduled) · ${platformLabel}`.replace(/\s+/g, " ")
                  : "—"}
              </span>
            </dd>
          </div>
          <div className="fact">
            <dt>Change</dt>
            <dd>
              <span className="fact__value">
                {trip?.changeStationName ?? "—"} ({trip?.changeStation ?? "—"})
              </span>
              <span className="fact__note">
                walk about {walkMin ?? "—"} min at the final tick · sigma ±{formatCompactDuration(decision.sigmaSec)} ·
                inferred
              </span>
            </dd>
          </div>
          <div className="fact">
            <dt>State path</dt>
            <dd>
              <span className="fact__value fact__value--small">{stateArc}</span>
              <span className="fact__note">
                {ticks[0].row.timeLabel} → {final.row.timeLabel} · feed {Math.max(1, Math.round(feedAge / 60))} min old
                at the final tick
              </span>
            </dd>
          </div>
          <div className="fact">
            <dt>Final decision</dt>
            <dd>
              <span className="fact__value">
                {final.row.stateWord} at {final.row.timeLabel}
              </span>
              <span className="fact__note">
                pMake {final.row.pMake} · 90% worst case {final.row.pLow} · slack {final.row.slack}
              </span>
            </dd>
          </div>
        </dl>
        <p className="legal-note">
          Synthetic fixture: train numbers, times, delays, platforms and next services are illustrative only — not real
          timetable or NTES data.
        </p>
      </section>

      <section className="card page-card prose" aria-labelledby="story-title">
        <div className="section__head">
          <h2 id="story-title" className="section__title">
            What happens
          </h2>
        </div>
        {narrative.paragraphs.map((paragraph) => (
          <p key={paragraph.slice(0, 48)}>{paragraph}</p>
        ))}
      </section>

      <section className="card page-card" aria-labelledby="states-title">
        <div className="section__head">
          <h2 id="states-title" className="section__title">
            States, tick by tick
          </h2>
          <p className="section__sub">
            Tick time (IST) · state · probability you make it (pMake) · 90% worst case (pLow) · slack · what changed.
            Slack is departure − expected arrival − walk; the 120 s boarding buffer is not part of slack.
          </p>
        </div>
        <div className="table-scroll">
          <table className="data-table data-table--compact">
            <caption className="sr-only">
              {summary.title}: state, pMake, pLow, slack and what changed at each replay tick
            </caption>
            <thead>
              <tr>
                <th scope="col">Tick (IST)</th>
                <th scope="col">State</th>
                <th scope="col">pMake</th>
                <th scope="col">pLow (90% worst case)</th>
                <th scope="col">Slack</th>
                <th scope="col">What changed</th>
              </tr>
            </thead>
            <tbody>
              {ticks.map((tick) => (
                <tr key={tick.seq}>
                  <td className="num">
                    <strong>{tick.row.timeLabel}</strong>
                  </td>
                  <td>
                    <StateTag state={tick.row.state} />
                  </td>
                  <td className="num">{tick.row.pMake}</td>
                  <td className="num">{tick.row.pLow}</td>
                  <td className="num">{tick.row.slack}</td>
                  <td>{tick.row.changed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card page-card" aria-labelledby="tells-title">
        <div className="section__head">
          <h2 id="tells-title" className="section__title">
            What Fog Mode tells you and why
          </h2>
          <p className="section__sub">
            The turning points of the replay, each with the rule ids, margins and code-decided sentences the engine
            attached to that tick. The final tick&rsquo;s full audit strip follows below.
          </p>
        </div>
        <ol className="turning-list">
          {turningPoints.map((tick) => (
            <li
              key={tick.seq}
              className={`turning tone-${tick.row.tone}${tick.row.tone === "unknown" ? " turning--unknown" : ""}`}
            >
              <div className="turning__head">
                <span className="turning__time">{tick.row.timeLabel}</span>
                <StateTag state={tick.row.state} />
                <span className="turning__headline">
                  {tick.headline} · pMake {tick.row.pMake} · 90% worst case {tick.row.pLow}
                </span>
              </div>
              <ol className="explain-list">
                {tick.highlights.map((item, index) => (
                  <li key={`${item.ruleId}-${index}`} className="explain-item">
                    <div className="explain-item__strip">
                      <code className="rule-id">{item.ruleId}</code>
                      <span className="margin">{marginText(item.margin)}</span>
                    </div>
                    <p className="explain-item__sentence">{item.sentence}</p>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      </section>

      <div>
        <p className="eyebrow">
          Final tick · {final.row.timeLabel} · {final.row.stateWord}
        </p>
        <WhyCard decision={decision} />
      </div>

      <NextServicesCard decision={decision} trip={trip} />

      <section className="stack" aria-labelledby="prov-title">
        <div className="section__head">
          <h2 id="prov-title" className="section__title">
            Provenance &amp; honesty
          </h2>
          <p className="section__sub">
            <strong>
              {label} {labelMeta.icon}
            </strong>{" "}
            — this scenario is a labelled fixture, not live data and not an NTES capture.{" "}
            {label === "REPLAY"
              ? "It is the synthetic ground-truth replay authored against the engine and replayed tick by tick through the same decision rules."
              : "It is a synthetic fixture whose train numbers, delays, platforms, fog risk and next services are illustrative; the arithmetic follows the same rules as the engine."}{" "}
            Every number in the text above comes from the engine, and the audit strip shows which rule produced it.
          </p>
        </div>
        <SourcesCard decision={decision} />
        <div className="card page-card">
          <h3>Honesty snapshot for this scenario</h3>
          <div className="table-scroll">
            <table className="data-table data-table--compact">
              <thead>
                <tr>
                  <th scope="col">Claim</th>
                  <th scope="col">Basis</th>
                  <th scope="col">Source</th>
                </tr>
              </thead>
              <tbody>
                {honesty.map((row) => (
                  <tr key={row.claim}>
                    <td>{row.claim}</td>
                    <td>
                      <BasisChip basis={row.basis} />
                    </td>
                    <td>{row.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="legal-note">
            Winter delay prior rows are measured context only — not an input to pMake or σ (the fog prior is wired into
            the walk and σ_walk; the delay prior is not). They show how severe winter delays get by train class.
          </p>
          <p className="card__foot">
            <Link className="text-link" href="/honesty/">
              Full honesty table, data-source licences, limitations and invariants →
            </Link>
          </p>
        </div>
      </section>

      <nav className="pager" aria-label="Scenario navigation">
        {neighbours.prev ? (
          <Link className="pager__prev" href={scenarioPath(neighbours.prev.id)}>
            <span className="pager__dir">← Previous scenario</span>
            <span className="pager__title">{neighbours.prev.title}</span>
          </Link>
        ) : (
          <Link className="pager__prev" href="/scenarios/">
            <span className="pager__dir">← All scenarios</span>
            <span className="pager__title">Five connections, tick by tick</span>
          </Link>
        )}
        {neighbours.next ? (
          <Link className="pager__next" href={scenarioPath(neighbours.next.id)}>
            <span className="pager__dir">Next scenario →</span>
            <span className="pager__title">{neighbours.next.title}</span>
          </Link>
        ) : (
          <Link className="pager__next" href={demoPresetPath(id)}>
            <span className="pager__dir">Replay it →</span>
            <span className="pager__title">Open {summary.title} in the demo</span>
          </Link>
        )}
      </nav>
    </main>
  );
}
