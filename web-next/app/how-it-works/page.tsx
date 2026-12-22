import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import {
  HOW_IT_WORKS_FAQS,
  STATE_THRESHOLDS,
  WORKED_EXAMPLE,
} from "@/lib/content";
import {
  faqJsonLd,
  pageMetadata,
  techArticleJsonLd,
} from "@/lib/seo";

const PATH = "/how-it-works/";

const DESCRIPTION =
  "The Fog Mode decision maths for humans and judges: slack, sigma, pMake, the 90% worst case pLow, pLow-based hysteresis, the stale rule, next-service catchability and a worked NDLS example.";

export const metadata: Metadata = pageMetadata({
  title: "How Fog Mode decides — the maths, plainly",
  description: DESCRIPTION,
  path: PATH,
});

export default function HowItWorksPage() {
  return (
    <main className="page-main" id="main">
      <JsonLd
        data={techArticleJsonLd({
          headline: "How Fog Mode decides whether you'll make the connection",
          description: DESCRIPTION,
          path: PATH,
          datePublished: "2026-12-20",
          dateModified: "2026-12-20",
          keywords: [
            "slack",
            "pMake",
            "pLow",
            "hysteresis",
            "stale data rule",
            "platform change estimate",
            "next service catchability",
          ],
        })}
      />
      <JsonLd data={faqJsonLd(HOW_IT_WORKS_FAQS)} />

      <header className="scenario-head">
        <p className="eyebrow">How it decides</p>
        <h1 className="page-title">Will you make your connection in the fog?</h1>
        <p className="page-lead">
          Two trains home, the first running late in winter fog, and a platform that can change at the junction.
          Fog Mode turns the two legs, the change station and a patchy feed into one state, the probability you make
          it and a 90% worst case. Everything below is the arithmetic behind that answer — the same formulas the
          engine, the replay and the tests run.
        </p>
        <div className="cta-row">
          <Link className="primary-button" href="/demo/">
            See it move in the demo →
          </Link>
          <Link className="secondary-button" href="/honesty/">
            Honesty, sources &amp; limits
          </Link>
        </div>
      </header>

      <section className="card page-card prose" aria-labelledby="pipeline-title">
        <h2 id="pipeline-title" className="section__title">
          The pipeline in one paragraph
        </h2>
        <p>
          For each evaluation the engine takes the scheduled arrival of leg 1 and departure of leg 2, the latest delay
          and platform evidence, the station&rsquo;s platform-change model and the fog estimate. It computes the
          expected arrival and departure, the walking time between platforms, and the slack left over. Uncertainty in
          each part is combined into σ, slack and σ become two probabilities (pMake and pLow), and a hysteretic state
          machine maps those probabilities to SAFE, WATCH, AT_RISK, MISSED or UNKNOWN. A staleness rule constrains what
          old evidence is allowed to do. Everything is computed in seconds and rounded only for display. The winter
          delay prior is not an engine input: it is measured context only — not an input to pMake or σ (the fog prior
          is wired; the delay prior is not).
        </p>
      </section>

      <section className="card page-card prose" aria-labelledby="slack-title">
        <h2 id="slack-title" className="section__title">
          1. Slack — the time you actually have
        </h2>
        <p className="formula">slack = depEst − arrEst − walk        (seconds)</p>
        <ul className="plain-list">
          <li>
            <strong>depEst</strong> — expected departure of the connecting train (timetable, shifted by any delay
            evidence and never earlier than now).
          </li>
          <li>
            <strong>arrEst</strong> — expected arrival of the first train (timetable + delay).
          </li>
          <li>
            <strong>walk</strong> — the platform-change walk estimate. It <strong>excludes the 120 s boarding
            buffer</strong>; the buffer is added in exactly two places: next-service catchability and the counterfactual
            reach-by time.
          </li>
        </ul>
        <p>
          Positive slack means you arrive at the platform with time to spare; negative slack means the first train is
          expected after the connecting train leaves. A positive slack is not automatically safe: if the uncertainty is
          large, the 90% worst case can still be poor. That is the whole point.
        </p>
        <h3>Counterfactual reach-by</h3>
        <p className="formula">reach-by = depEst − 120 s</p>
        <p>
          &ldquo;If you&rsquo;re on platform 14 by 21:36, you make it.&rdquo; The counterfactual close in every alert is
          the departure estimate minus the two-minute boarding buffer, rendered in IST. The platform clause is omitted
          when the platform is unknown.
        </p>
        <h3>Next-service catchability</h3>
        <p className="formula">catchable  ⇔  dep ≥ arrEst + walk + 120 s</p>
        <p>
          A later train is catchable when its departure is at least your expected arrival plus the walk plus the 120 s
          boarding buffer. <code>nextService</code> is the earliest catchable service (or <code>null</code>);{" "}
          <code>alternatives</code> lists up to three later candidates, each marked <code>catchable</code> or{" "}
          <code>cant_make_it</code> with the same probability model. Running days and day rollover are handled, the
          same train is never suggested, and platform chips appear only when a candidate carries a platform —{" "}
          <code>(PF 12)</code> observed, <code>(PF 12*)</code> tentative, nothing when unknown.
        </p>
      </section>

      <section className="card page-card prose" aria-labelledby="sigma-title">
        <h2 id="sigma-title" className="section__title">
          2. Uncertainty σ — how sure the numbers are
        </h2>
        <p className="formula">
          {"σ = max(60 s, hypot(σ_arr_eff, σ_walk, σ_dep))\nσ_walk = (p90 − median) / 1.28"}
        </p>
        <ul className="plain-list">
          <li>
            <strong>σ_arr</strong> — arrival uncertainty of the first train; it widens when the feed is stale (see
            below) and when the evidence is only scheduled rather than observed.
          </li>
          <li>
            <strong>σ_walk</strong> — spread of the station&rsquo;s platform-change estimate, derived from its
            median-to-p90 range.
          </li>
          <li>
            <strong>σ_dep</strong> — small uncertainty on the connecting train&rsquo;s departure.
          </li>
          <li>
            <strong>σ floor</strong> — 60 s, so a zero-variance input can never divide by zero.
          </li>
        </ul>
        <h3>Platform-change walk</h3>
        <p className="formula">
          {"walk = median(plat1 → plat2) × (1 + 0.5 × fog)\nchange = clamp(ceil((4 + 0.40·d·D + V)·M), 6, 25) minutes\nd = (P − 1) / 3\nD = 1 + 0.25·max(0, 2 − F)\nV = 6 stairs · 4 step-free · 5 unknown\nM = 1.15 when P ≥ 10"}
        </p>
        <p>
          P is the number of platforms, F the number of footbridges. A same-platform or same-island change is always 3
          minutes. Unknown platforms use V = 5 and widen the uncertainty; platform numbers are never cached or
          invented. <strong>NDLS</strong> (P 16, F 3, step-free) comes out at 12 minutes. P is measured (Wikipedia
          infoboxes, corroborated with OSM refs); F, step-free and the formula constants are inferred.
        </p>
        <h3>Winter fog</h3>
        <p className="formula">
          {"fogRisk = clamp01(P1k[station][month][band(hour)] × V(vis) × D(T − Td))\nD = exp(−0.18 × max(0, (T − Td) − 1))"}
        </p>
        <p>
          The fog estimate is an <strong>estimate</strong>: it only stretches the platform-change walk (up to +50% at
          full fog risk) and σ_walk, and at fogRisk ≥ 0.30 recommends booking one earlier service. Visibility is not
          delay minutes, and the constants are uncalibrated. The priors come from airport METARs — an airport proxy,
          not line-side visibility.
        </p>
        <p>
          The fog prior <strong>is wired into the decision</strong>: fogRisk changes the walk and σ_walk (so it changes
          pMake and pLow) and the earlier-service recommendation; for example Patna 07:00 = 0.336 → +8 min buffer +
          earlier service. By contrast, the winter delay prior (pjay-in/indian-railways-delays, CC BY 4.0, 28.5M rows
          Feb 2025–Feb 2026, only 3 winter days sampled) is <strong>measured context only — not an input to pMake or
          σ</strong> (the fog prior is wired; the delay prior is not). It shows how severe winter delays get by train
          class.
        </p>
      </section>

      <section className="card page-card prose" aria-labelledby="prob-title">
        <h2 id="prob-title" className="section__title">
          3. Probability you make it, and the 90% worst case
        </h2>
        <p className="formula">
          {"pMake = Φ(slack / σ)\npLow  = Φ(slack / σ − 1.28)"}
        </p>
        <p>
          Φ is the standard normal CDF. <strong>pMake</strong> (probability you make it) and <strong>pLow</strong> (the
          90% worst case, a one-sided 90% lower bound) are the only two probability figures in Fog Mode. There is no
          separate confidence number anywhere, and pLow is a probability line, not a subtraction from slack.
        </p>
        <ul className="plain-list">
          <li>
            <strong>SAFE ✓</strong> — you&rsquo;re on track.
          </li>
          <li>
            <strong>WATCH ◐</strong> — tight, but doable; no alert unless the state changes.
          </li>
          <li>
            <strong>AT_RISK ▲</strong> — connection at risk (never &ldquo;you will miss it&rdquo;).
          </li>
          <li>
            <strong>MISSED ✕</strong> — likely missed; the wording moves forward to the next service.
          </li>
          <li>
            <strong>UNKNOWN ?</strong> — data is missing or insufficient; Fog Mode will not guess.
          </li>
        </ul>
        <p>
          Every state ships with its icon and word, so colour is never the only signal.
        </p>
      </section>

      <section className="card page-card prose" aria-labelledby="thresholds-title">
        <h2 id="thresholds-title" className="section__title">
          4. The state machine — pLow bands with hysteresis
        </h2>
        <p>
          States are driven by <strong>pLow</strong> (with the pMake equivalent in brackets). Each boundary has a 0.10
          hysteresis gap in pLow, so a trip cannot flap between states:
        </p>
        <ul className="plain-list">
          <li>
            <strong>SAFE → AT_RISK</strong> if pLow &lt; 0.40 [pMake &lt; 0.848].
          </li>
          <li>
            <strong>SAFE → WATCH</strong> if pLow &lt; 0.50 [pMake &lt; 0.900] and pLow ≥ 0.40.
          </li>
          <li>
            <strong>WATCH → AT_RISK</strong> if pLow &lt; 0.40 [pMake &lt; 0.848].
          </li>
          <li>
            <strong>WATCH → SAFE</strong> if pLow &gt; 0.60 [pMake &gt; 0.937].
          </li>
          <li>
            <strong>AT_RISK → WATCH</strong> if pLow &gt; 0.50 [pMake &gt; 0.900]; otherwise it stays AT_RISK.
          </li>
        </ul>
        <div className="table-scroll">
          <table className="data-table data-table--compact">
            <caption className="sr-only">Fog Mode state transition thresholds</caption>
            <thead>
              <tr>
                <th scope="col">From</th>
                <th scope="col">To</th>
                <th scope="col">Condition (pLow)</th>
                <th scope="col">pMake equivalent</th>
              </tr>
            </thead>
            <tbody>
              {STATE_THRESHOLDS.map((row) => (
                <tr key={`${row.from}-${row.to}-${row.condition}`}>
                  <td>
                    <strong>{row.from}</strong>
                  </td>
                  <td>
                    <strong>{row.to}</strong>
                  </td>
                  <td>{row.condition}</td>
                  <td>{row.pMake ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="callout">
          <strong>AT_RISK enters at pLow &lt; 0.40 and exits at pLow &gt; 0.50. WATCH exits to SAFE at pLow &gt; 0.60.</strong>{" "}
          That leaves a hysteresis gap of 0.10 in pLow on each boundary, so flapping is impossible in the band pLow ∈
          (0.40, 0.50): once inside it, the state holds until pLow leaves the band on one side or the other.
        </p>
        <h3>Last service, MISSED and UNKNOWN</h3>
        <ul className="plain-list">
          <li>
            <strong>Last-service threshold 0.55</strong> — when no later service exists, a pMake below 0.55 adds the
            last-service reason to the decision. It is a reason only; it does not replace the state thresholds.
          </li>
          <li>
            <strong>MISSED</strong> iff <code>now ≥ depEst</code> and <code>arrEst &gt; depEst</code>. The connecting
            train has left and the first train is expected after it.
          </li>
          <li>
            <strong>UNKNOWN</strong> is reserved for missing or insufficient data (no feed, null delay, cancelled leg)
            — never for staleness alone.
          </li>
          <li>
            <strong>Alerts</strong> are sent on transitions only, with a 10-minute cooldown; an escalation bypasses the
            cooldown, and the all-clear is sent once.
          </li>
        </ul>
      </section>

      <section className="card page-card prose" aria-labelledby="stale-title">
        <h2 id="stale-title" className="section__title">
          5. Stale data — what old evidence is allowed to do
        </h2>
        <p className="formula">
          {"stalenessSec = now − observedAt\nstale  ⇔  stalenessSec > 600 s\nσ_stale = min(360 s, hypot(60 s, 0.5 × stalenessSec))\nσ_arr_eff = stale ? σ_stale : σ_arr"}
        </p>
        <p>
          Once the newest live update is more than 10 minutes old, arrival uncertainty widens: σ_stale reaches 306 s at
          10 minutes and hits its 360 s cap at about 710 s of staleness. Then the <strong>stale state rule</strong>{" "}
          applies to the state computed with the normal thresholds:
        </p>
        <ul className="plain-list">
          <li>
            <strong>Capped WATCH (STALE_CAP_WATCH)</strong> — a raw AT_RISK is capped at WATCH.{" "}
            <em>Stale feed data never raises AT_RISK.</em> Raw SAFE stays SAFE and raw WATCH stays WATCH. The banner
            reads: &ldquo;Data is stale (N min old) — we will not raise AT_RISK until fresh evidence arrives.&rdquo;
          </li>
          <li>
            <strong>Sticky AT_RISK (STALE_HOLD_AT_RISK)</strong> — if the previous state was AT_RISK, it stays AT_RISK.
            <em> AT_RISK clears only on fresh evidence.</em> The banner reads: &ldquo;Data is stale (N min old) —
            AT_RISK stays until fresh evidence arrives. Stale data cannot clear it.&rdquo;
          </li>
          <li>
            <strong>Timetable-infeasible exception</strong> — a plan the timetable itself makes infeasible (for example
            the last service already gone per timetable, independent of the feed) may still raise AT_RISK or MISSED
            while stale.
          </li>
          <li>
            <strong>UNKNOWN is never produced by staleness alone.</strong> Data that is missing goes to UNKNOWN; data
            that is merely old is capped or held.
          </li>
        </ul>
        <p>
          While stale, the next check backs off (up to every 10 minutes) and no new alert is raised just because time
          passed.
          In the engine&rsquo;s fixtures, both stale variants are exercised by the{" "}
          <Link className="text-link" href="/scenarios/stale-feed/">
            Stale feed
          </Link>{" "}
          scenario: STALE_CAP_WATCH caps a raw AT_RISK at WATCH, then STALE_HOLD_AT_RISK holds AT_RISK through a stale
          update that would otherwise clear it, before fresh evidence steps the state down.
        </p>
      </section>

      <section className="card page-card" aria-labelledby="worked-title">
        <div className="section__head">
          <h2 id="worked-title" className="section__title">
            6. {WORKED_EXAMPLE.title}
          </h2>
          <p className="section__sub">{WORKED_EXAMPLE.subtitle}</p>
        </div>
        <dl className="fact-grid">
          {WORKED_EXAMPLE.facts.map((fact) => (
            <div key={fact.label} className="fact">
              <dt>{fact.label}</dt>
              <dd>
                <span className="fact__value">{fact.value}</span>
                <span className="fact__note">{fact.note}</span>
              </dd>
            </div>
          ))}
        </dl>
        <ol className="explain-list">
          {WORKED_EXAMPLE.steps.map((step, index) => (
            <li key={`${step.ruleId}-${index}`} className="explain-item">
              <div className="explain-item__strip">
                <code className="rule-id">{step.ruleId}</code>
                <span className="margin">{step.margin}</span>
              </div>
              <p className="explain-item__sentence">{step.sentence}</p>
            </li>
          ))}
        </ol>
        <p className="callout">{WORKED_EXAMPLE.footer}</p>
        <h3>What would change it</h3>
        <ul className="plain-list">
          {WORKED_EXAMPLE.whatWouldChangeIt.map((line) => (
            <li key={line.slice(0, 40)}>{line}</li>
          ))}
        </ul>
        <p className="legal-note">
          Platform 14 is observed and platform 9* is tentative: a platform chip is shown only when the feed reports a
          platform, <code>*</code> marks a tentative one, and nothing is cached. Leg-1 data is 6 min old; leg 2 is the
          timetable.
        </p>
      </section>

      <section className="card page-card prose" aria-labelledby="egress-title">
        <h2 id="egress-title" className="section__title">
          From rules to sentences
        </h2>
        <p>
          The engine prints an audit strip for every decision: each entry is a rule id, a margin and a sentence. The
          wording is code-decided — every number in a sentence is interpolated from engine outputs — and the wording
          never says &ldquo;you will miss&rdquo;. It says &ldquo;at risk&rdquo; or &ldquo;likely&rdquo;, with the
          probability attached. The demo&rsquo;s &ldquo;Why this alert&rdquo; card and every scenario page show that
          strip as-is.
        </p>
        <p>
          Time is stored as UTC epoch and rendered in IST (Asia/Kolkata, +05:30, no DST); the engine never reads the
          wall clock itself — the evaluation time is injected, so replays are deterministic. A 00:05 departure after
          midnight belongs to the next service day.
        </p>
      </section>

      <section aria-labelledby="maths-faq-title">
        <div className="section__head">
          <h2 id="maths-faq-title" className="section__title">
            Common questions about the maths
          </h2>
          <p className="section__sub">The same answers are in this page&rsquo;s FAQ structured data.</p>
        </div>
        <div className="faq-list">
          {HOW_IT_WORKS_FAQS.map((faq) => (
            <article key={faq.question} className="card faq-item">
              <h3 className="faq-item__question">{faq.question}</h3>
              <p className="faq-item__answer">{faq.answer}</p>
            </article>
          ))}
        </div>
      </section>

      <p className="section-foot">
        Next:{" "}
        <Link className="text-link" href="/honesty/">
          what is measured, inferred and guessed — sources, licences and limits
        </Link>{" "}
        ·{" "}
        <Link className="text-link" href="/demo/">
          try the interactive demo
        </Link>{" "}
        ·{" "}
        <Link className="text-link" href="/scenarios/fog-morning-ndls/">
          read the Fog morning at NDLS scenario
        </Link>
        .
      </p>
    </main>
  );
}
