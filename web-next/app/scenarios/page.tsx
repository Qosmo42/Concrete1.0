import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { SCENARIO_IDS, SCENARIO_SUMMARIES, scenarioPath } from "@/lib/scenarios";
import { breadcrumbJsonLd, itemListJsonLd, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Scenarios — five two-leg connections, tick by tick",
  description:
    "Read what happens in each Fog Mode scenario: a fog morning at NDLS, a platform flip at Howrah, the last train home across midnight, a stale feed at Kanpur Central, and both legs running late at Varanasi.",
  path: "/scenarios/",
});

export default function ScenariosPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Scenarios", path: "/scenarios/" },
  ];

  return (
    <main className="page-main" id="main">
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <JsonLd
        data={itemListJsonLd({
          name: "Fog Mode scenarios",
          items: SCENARIO_SUMMARIES.map((scenario) => ({ name: scenario.title, path: scenarioPath(scenario.id) })),
        })}
      />

      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <ol>
          <li>
            <Link href="/">Home</Link>
          </li>
          <li>
            <span aria-current="page">Scenarios</span>
          </li>
        </ol>
      </nav>

      <header className="scenario-head">
        <p className="eyebrow">Scenarios · {SCENARIO_IDS.length} replays</p>
        <h1 className="page-title">Five connections, tick by tick</h1>
        <p className="page-lead">
          Each scenario is a synthetic replay that runs through the same decision rules as the engine. Every page shows
          what happens, the state, probability you make it (pMake), 90% worst case (pLow) and slack at each tick, the
          code-decided sentences behind the turning points, and where the numbers come from. Every scenario also opens
          directly in the interactive demo.
        </p>
      </header>

      <ul className="preset-list scenario-list">
        {SCENARIO_SUMMARIES.map((scenario, index) => (
          <li key={scenario.id}>
            <Link className="preset-card" href={scenarioPath(scenario.id)}>
              <span className="preset-card__top">
                <span className="preset-card__title">
                  {index + 1}. {scenario.title}
                </span>
                {scenario.tag && <span className="tag">{scenario.tag}</span>}
              </span>
              <span className="preset-card__blurb">{scenario.blurb}</span>
              <span className="preset-card__meta">
                <span className="preset-card__hint">{scenario.dataAgeHint}</span>
                <span className="preset-card__cta" aria-hidden="true">
                  Read the scenario →
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <p className="section-foot">
        Prefer to watch it move?{" "}
        <Link className="text-link" href="/demo/">
          Open the interactive demo
        </Link>{" "}
        or read{" "}
        <Link className="text-link" href="/how-it-works/">
          how the maths works
        </Link>
        .
      </p>
    </main>
  );
}
