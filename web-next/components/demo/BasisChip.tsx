import type { Basis } from "@/lib/types";
import { BASIS_HINT, BASIS_LABEL } from "@/lib/format";

/** Basis chip: measured / inferred / guessed — the label itself carries the meaning. */
export function BasisChip({ basis }: { basis: Basis }) {
  const safe: Basis = basis === "measured" || basis === "inferred" || basis === "guessed" ? basis : "guessed";
  return (
    <span className={`basis-chip basis-chip--${safe}`} title={BASIS_HINT[safe]}>
      {BASIS_LABEL[safe]}
    </span>
  );
}
