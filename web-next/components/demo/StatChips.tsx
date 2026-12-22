import type { Decision, TripInfo } from "@/lib/types";
import { getPriorChips } from "@/lib/format";

interface StatChipsProps {
  decision: Decision;
  trip?: TripInfo | null;
}

/**
 * Small prior chips, rendered only when the decision/trip actually carries
 * the metadata: "Winter delay prior: p90 95 min (MEX)" and
 * "Platform change: ~10 min (inferred)". Omitted entirely otherwise.
 */
export function StatChips({ decision, trip }: StatChipsProps) {
  const chips = getPriorChips(decision, trip);
  if (!chips.winterDelay && !chips.platformChange) return null;

  return (
    <ul className="stat-chips" aria-label="Priors used by this decision">
      {chips.winterDelay && (
        <li className="stat-chip" title={chips.winterDelayHint}>
          {chips.winterDelay}
        </li>
      )}
      {chips.platformChange && (
        <li className="stat-chip" title={chips.platformChangeHint}>
          {chips.platformChange}
        </li>
      )}
    </ul>
  );
}
