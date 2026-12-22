import type { Decision } from "@/lib/types";
import { LABEL_META, formatAge, formatISTTime } from "@/lib/format";
import { BasisChip } from "./BasisChip";
import { LabelBadge } from "./LabelBadge";

interface SourcesCardProps {
  decision: Decision;
}

/** Provenance list: source name, age ("22 min ago"), basis chip, label badge. */
export function SourcesCard({ decision }: SourcesCardProps) {
  const provenance = decision.provenance;
  const sources = Array.isArray(provenance?.sources) ? provenance.sources : [];
  const label = provenance?.label && provenance.label in LABEL_META ? provenance.label : "SIMULATED";
  const nextCheck = formatISTTime(decision.nextCheckAt);

  return (
    <section className="card sources-card" aria-labelledby="sources-title">
      <div className="card__head">
        <h2 id="sources-title" className="card__title">
          Provenance &amp; sources
        </h2>
        <LabelBadge label={label} />
      </div>

      {sources.length === 0 ? (
        <p className="muted">No sources were attached to this decision.</p>
      ) : (
        <ul className="source-list">
          {sources.map((source, index) => {
            const observedAt = formatISTTime(source.at);
            return (
              <li key={`${source.name}-${index}`} className="source">
                <div className="source__main">
                  <span className="source__name">{source.name}</span>
                  <span className="source__age" title={observedAt ? `Observed ${observedAt} IST` : undefined}>
                    {formatAge(source.ageSec)}
                    {observedAt ? ` · observed ${observedAt} IST` : ""}
                  </span>
                </div>
                <div className="source__meta">
                  <BasisChip basis={source.basis} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {nextCheck && <p className="card__foot">Next check at {nextCheck} IST.</p>}
    </section>
  );
}
