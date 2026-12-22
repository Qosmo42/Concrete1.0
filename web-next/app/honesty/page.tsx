import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { BasisChip } from "@/components/demo/BasisChip";
import { LabelBadge } from "@/components/demo/LabelBadge";
import { getMockMeta } from "@/lib/api/mock";
import { INVARIANT_NOTES, LIMITATIONS, SOURCE_LICENCES } from "@/lib/content";
import { breadcrumbJsonLd, pageMetadata, webPageJsonLd } from "@/lib/seo";
import { INVARIANT_FOOTER, SITE_AFFILIATION } from "@/lib/site";

const PATH = "/honesty/";

const DESCRIPTION =
  "The Fog Mode honesty table: every claim with its basis (measured, inferred or guessed) and source, data-source licences and attribution, limitations, invariants and what we do not do.";

export const metadata: Metadata = pageMetadata({
  title: "Honesty — what is measured, inferred and guessed",
  description: DESCRIPTION,
  path: PATH,
});

export default function HonestyPage() {
  const honesty = getMockMeta().honesty;
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Honesty", path: PATH },
  ];

  return (
    <main className="page-main" id="main">
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <JsonLd data={webPageJsonLd({ name: "Fog Mode — honesty, sources and limits", description: DESCRIPTION, path: PATH })} />

      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <ol>
          <li>
            <Link href="/">Home</Link>
          </li>
          <li>
            <span aria-current="page">Honesty</span>
          </li>
        </ol>
      </nav>

      <header className="scenario-head">
        <p className="eyebrow">Provenance</p>
        <h1 className="page-title">Honesty, sources &amp; limits</h1>
        <p className="page-lead">
          Every claim carries its basis: <strong>measured</strong>, <strong>inferred</strong> or{" "}
          <strong>guessed</strong>. This page is the whole ledger — what we know, what we estimate, what we are
          guessing, where each number comes from, and what Fog Mode is not.
        </p>
        <div className="scenario-head__meta">
          <LabelBadge label="LIVE" />
          <span className="muted">● real feed from the API</span>
          <LabelBadge label="REPLAY" />
          <span className="muted">◐ same engine, recorded data</span>
          <LabelBadge label="SIMULATED" />
          <span className="muted">○ same engine, synthetic demo data</span>
        </div>
      </header>

      <section className="card page-card" aria-labelledby="table-title">
        <div className="section__head">
          <h2 id="table-title" className="section__title">
            Honesty table
          </h2>
          <p className="section__sub">
            The same rows the demo&rsquo;s Honesty panel shows. A basis chip always travels with its claim.
          </p>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <caption className="sr-only">Honesty table: claim, basis and source</caption>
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
                  <td>
                    <strong>{row.claim}</strong>
                  </td>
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
          <strong>Winter delay prior is context only.</strong> The “Winter delay prior” rows above are measured
          context only — not an input to pMake or σ (the fog prior is wired into the walk and σ_walk; the delay prior
          is not). They show how severe winter delays get by train class: pjay-in/indian-railways-delays (CC BY 4.0,
          28.5M rows Feb 2025–Feb 2026, only 3 winter days sampled, upstream Kaggle MIT).
        </p>
        <p className="card__foot">
          <strong>measured</strong> = directly observed or measured data · <strong>inferred</strong> = estimated with
          a model or heuristic · <strong>guessed</strong> = uncalibrated assumption, treat as a placeholder.
        </p>
      </section>

      <section className="card page-card" aria-labelledby="sources-title">
        <div className="section__head">
          <h2 id="sources-title" className="section__title">
            Data sources, licences &amp; attribution
          </h2>
          <p className="section__sub">
            What each source is used for, the terms it comes under, and how it is credited. RailRadar and any live
            source are called at runtime only — no snapshots are redistributed.
          </p>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <caption className="sr-only">Data sources, use, licence and attribution</caption>
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">Used for</th>
                <th scope="col">Licence / terms</th>
                <th scope="col">Attribution</th>
              </tr>
            </thead>
            <tbody>
              {SOURCE_LICENCES.map((row) => (
                <tr key={row.source}>
                  <td>
                    <strong>{row.source}</strong>
                  </td>
                  <td>{row.use}</td>
                  <td>{row.licence}</td>
                  <td>{row.attribution}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="callout">
          Attribution in short: Data by RailRadar · Weather data by Open-Meteo.com (CC BY 4.0) · NOAA/AWC (public
          domain) · IEM ASOS hourly METARs · (c) Ogimet, https://www.ogimet.com · pjay-in/indian-railways-delays (CC BY
          4.0; upstream Kaggle rxydenxd/indian-railways-delay-dataset, MIT) · railgrid-india (MIT) · © OpenStreetMap
          contributors (ODbL 1.0). Our code is MIT.
        </p>
        <p className="legal-note">
          <strong>NTES is not used.</strong> Fog Mode makes no NTES calls at build time, runtime or in tests, does not
          scrape NTES (or any other portal), and holds no NTES captures. Public fixtures are synthetic or
          railgrid-derived.
        </p>
      </section>

      <section className="card page-card prose" aria-labelledby="limits-title">
        <h2 id="limits-title" className="section__title">
          Limitations
        </h2>
        <p>
          These are the things Fog Mode does not know or cannot promise. They are part of the product, not fine print.
        </p>
        <ul className="plain-list">
          {LIMITATIONS.map((item) => (
            <li key={item.slice(0, 40)}>{item}</li>
          ))}
        </ul>
        <p className="callout callout--warn">
          <strong>Constants are uncalibrated.</strong> Visibility is not delay minutes. Fog risk only stretches the
          platform-change walk and σ_walk and can recommend booking one earlier service; it is never presented as a
          train delay forecast. Platform-change constants (F, step-free, change minutes) are inferred from a
          15-station fixture.
        </p>
      </section>

      <section className="card page-card prose" aria-labelledby="invariants-title">
        <h2 id="invariants-title" className="section__title">
          Invariants
        </h2>
        <p>
          Four statements are rendered in the footer of every page. They are enforced by the engine and its tests, and
          the demo prints the same line:
        </p>
        <p className="formula">{INVARIANT_FOOTER}</p>
        <ol className="plain-list">
          {INVARIANT_NOTES.map((note) => (
            <li key={note.invariant}>
              <strong>{note.invariant}.</strong> {note.detail}
            </li>
          ))}
        </ol>
        <p>
          The one exception to the first two is written into the rule: a <strong>timetable-infeasible plan</strong> —
          for example the last service already gone per timetable, independent of the feed — may still raise AT_RISK or
          MISSED while the feed is stale. It is the timetable that makes the plan infeasible, not old feed data.
        </p>
        <h3>Thresholds behind the states</h3>
        <p>
          States use pLow-based hysteretic bands. <strong>AT_RISK enters at pLow &lt; 0.40 and exits at pLow &gt; 0.50</strong>{" "}
          [pMake 0.848 / 0.900]; <strong>WATCH exits to SAFE at pLow &gt; 0.60</strong> [pMake &gt; 0.937] and is entered
          from SAFE when pLow &lt; 0.50 and at least 0.40 [pMake &lt; 0.900]. The 0.10 gap in pLow on each boundary is
          hysteresis, so flapping is impossible in the band pLow between 0.40 and 0.50. The last-service threshold
          (pMake below 0.55) adds a reason only. MISSED (now ≥ depEst and arrEst &gt; depEst), UNKNOWN (missing data
          only) and the 120 s boarding buffer are unchanged.
        </p>
        <p>
          Related invariants from the engine: more slack never lowers pMake; pMake never returns NaN; evidence is
          monotonic in <code>evidenceSeq</code>, so an older update arriving after a newer one is dropped; every number
          in the rendered wording equals an engine output.
        </p>
      </section>

      <section className="card page-card prose" aria-labelledby="affiliation-title">
        <h2 id="affiliation-title" className="section__title">
          Independence
        </h2>
        <p>
          <strong>{SITE_AFFILIATION}</strong> Fog Mode is an independent project. It is not endorsed by, connected to or
          acting on behalf of Indian Railways, IRCTC or NTES. Always check station displays and official announcements;
          Fog Mode is a decision aid, not a guarantee.
        </p>
        <div className="cta-row">
          <Link className="primary-button" href="/demo/">
            See the labels in the demo →
          </Link>
          <Link className="secondary-button" href="/how-it-works/">
            How the maths works
          </Link>
        </div>
      </section>
    </main>
  );
}
