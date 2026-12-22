import type { ProvenanceLabel } from "@/lib/types";
import { LABEL_META } from "@/lib/format";

/** Provenance badge: LIVE ● / REPLAY ◐ / SIMULATED ○ — icon + word, never colour alone. */
export function LabelBadge({ label }: { label: ProvenanceLabel }) {
  const meta = LABEL_META[label] ?? LABEL_META.SIMULATED;
  const key = label in LABEL_META ? label.toLowerCase() : "simulated";
  return (
    <span
      className={`mode-badge mode-badge--${key}`}
      title={meta.title}
      aria-label={`Data mode: ${meta.word} — ${meta.title}`}
    >
      <span aria-hidden="true">{meta.icon}</span> {meta.word}
    </span>
  );
}
