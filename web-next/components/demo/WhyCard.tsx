import type { Decision, DecisionParts } from "@/lib/types";
import { formatISTTime } from "@/lib/format";

interface WhyCardProps {
  decision: Decision;
}

function formatMargin(margin: string | number): string {
  if (typeof margin === "number") {
    if (!Number.isFinite(margin)) return String(margin);
    return `${margin > 0 ? "+" : ""}${margin}`;
  }
  return String(margin);
}

function safeToken(value: string): string | null {
  const token = value.trim().toLowerCase().replace(/[^a-z_-]/g, "");
  return token ? token : null;
}

function partsRows(parts: DecisionParts | undefined): Array<{ label: string; value: string }> {
  if (!parts) return [];
  const rows: Array<{ label: string; value: string }> = [];
  const push = (label: string, value: string | null) => {
    if (value != null && value !== "") rows.push({ label, value });
  };
  const clock = (value: unknown): string | null => {
    if (value == null) return null;
    const formatted = formatISTTime(value);
    return formatted ? `${formatted} IST` : String(value);
  };
  const seconds = (value: unknown): string | null =>
    typeof value === "number" && Number.isFinite(value) ? `${Math.round(value)} s` : null;

  push("arrEst", clock(parts.arrEst));
  push("depEst", clock(parts.depEst));
  push("walk", seconds(parts.walk));
  push("sigmaArr", seconds(parts.sigmaArr));
  push("sigmaWalk", seconds(parts.sigmaWalk));
  push("sigmaDep", seconds(parts.sigmaDep));
  push("staleSec", seconds(parts.staleSec));
  push("fog", typeof parts.fog === "number" && Number.isFinite(parts.fog) ? String(parts.fog) : null);
  return rows;
}

/**
 * "Why this alert": the audit strip of explain[] items (rule id → margin →
 * number-checked sentence), then reasons[] when the engine attached them, and
 * a collapsible view of the raw engine inputs.
 */
export function WhyCard({ decision }: WhyCardProps) {
  const explain = Array.isArray(decision.explain) ? decision.explain : [];
  const reasons = Array.isArray(decision.reasons) ? decision.reasons : [];
  const parts = partsRows(decision.parts);

  return (
    <section className="card why-card" aria-labelledby="why-title">
      <div className="card__head">
        <h2 id="why-title" className="card__title">
          Why this alert
        </h2>
        <span className="card__sub">rule → margin → wording</span>
      </div>

      {explain.length > 0 ? (
        <ol className="explain-list">
          {explain.map((item, index) => (
            <li key={`${item.ruleId}-${index}`} className="explain-item">
              <div className="explain-item__strip">
                <code className="rule-id">{item.ruleId}</code>
                <span className="margin">{formatMargin(item.margin)}</span>
              </div>
              <p className="explain-item__sentence">{item.sentence}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">No arithmetic trace was attached to this decision.</p>
      )}

      {reasons.length > 0 && (
        <div className="reasons">
          <h3 className="subheading">Triggered rules</h3>
          <ul className="reason-list">
            {reasons.map((reason, index) => {
              const severity = reason.severity ? safeToken(reason.severity) : null;
              return (
                <li key={`${reason.ruleId}-${index}`} className="reason">
                  <div className="reason__strip">
                    <code className="rule-id">{reason.ruleId}</code>
                    {severity && <span className={`severity severity--${severity}`}>{reason.severity}</span>}
                  </div>
                  <p>{reason.text}</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {parts.length > 0 && (
        <details className="parts">
          <summary>Engine inputs</summary>
          <dl className="parts-grid">
            {parts.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </section>
  );
}
