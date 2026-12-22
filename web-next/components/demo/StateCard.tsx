import type { Decision, TripInfo } from "@/lib/types";
import {
  STATE_META,
  clamp01,
  deriveCounterfactual,
  formatCompactDuration,
  formatPercent,
  formatSlack,
} from "@/lib/format";

interface StateCardProps {
  decision: Decision;
  trip?: TripInfo | null;
}

/**
 * Hero card: state word + icon (never colour alone), probability you make it
 * (pMake), 90% worst case (pLow), the probability band, slack, and the
 * counterfactual close.
 */
export function StateCard({ decision, trip }: StateCardProps) {
  const meta = STATE_META[decision.state] ?? STATE_META.UNKNOWN;
  const pMake = clamp01(decision.pMake);
  const pLowRaw = clamp01(decision.pLow);
  const lowPct = Math.min(pLowRaw, pMake);
  const pMakePct = formatPercent(pMake);
  const pLowPct = formatPercent(pLowRaw);
  const bandWidth = Math.max(0, (pMake - lowPct) * 100);

  const gaugeLabel = `Probability you make it ${pMakePct}; 90% worst case ${pLowPct}; shaded band from ${formatPercent(
    lowPct
  )} to ${pMakePct}.`;
  const counterfactual = deriveCounterfactual(decision, trip);

  return (
    <section
      className={`card state-card tone-${meta.tone}`}
      aria-labelledby="state-heading"
      data-state={decision.state}
    >
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {`State: ${meta.word}. ${meta.headline}. Probability you make it ${pMakePct}; 90% worst case ${pLowPct}.`}
      </p>

      <div className="state-card__head">
        <span className="state-pill">
          <span className="state-pill__icon" aria-hidden="true">
            {meta.icon}
          </span>
          <span className="state-pill__word">{meta.word}</span>
        </span>
      </div>

      <h2 id="state-heading" className="state-headline">
        {meta.headline}
      </h2>
      <p className="state-hint">{meta.hint}</p>

      <dl className="prob-grid">
        <div className="prob">
          <dt className="prob__label">Probability you make it</dt>
          <dd className="prob__value">{pMakePct}</dd>
        </div>
        <div className="prob prob--secondary">
          <dt className="prob__label">90% worst case</dt>
          <dd className="prob__value">{pLowPct}</dd>
        </div>
      </dl>

      <div className="gauge" role="img" aria-label={gaugeLabel}>
        <div className="gauge__track">
          <span
            className="gauge__band"
            style={{ left: `${lowPct * 100}%`, width: `${bandWidth}%` }}
          />
          <span className="gauge__tick" style={{ left: "60%" }} />
          <span className="gauge__tick gauge__tick--watch" style={{ left: "75%" }} />
          <span className="gauge__tick" style={{ left: "90%" }} />
          <span className="gauge__marker" style={{ left: `${pMake * 100}%` }} />
        </div>
        <div className="gauge__scale" aria-hidden="true">
          <span>0%</span>
          <span>50%</span>
          <span>100%</span>
        </div>
        <p className="gauge__caption">
          90% worst case {pLowPct} → probability {pMakePct}. Ticks at 60%, 75% and 90%.
        </p>
      </div>

      <div className="slack-row">
        <div className="slack-row__main">
          <span className="label">Slack</span>
          <strong className="slack-value">{formatSlack(decision.slackSec)}</strong>
        </div>
        <span className="slack-row__sigma">uncertainty ±{formatCompactDuration(decision.sigmaSec)}</span>
      </div>

      {counterfactual && (
        <div className={`counterfactual counterfactual--${counterfactual.tone}`}>
          <p className="counterfactual__headline">
            <span className="counterfactual__icon" aria-hidden="true">
              {counterfactual.tone === "needed" ? "→" : "✓"}
            </span>
            <span>{counterfactual.headline}</span>
          </p>
          {counterfactual.detail && <p className="counterfactual__detail">{counterfactual.detail}</p>}
        </div>
      )}
    </section>
  );
}
