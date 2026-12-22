import type { Answer } from "../../shared/contract.ts";
import { CheckIcon, CrossIcon, TildeIcon } from "./icons.tsx";

/** "none" is a slot nobody has answered. It is not the same as busy. */
export type AnswerLook = Answer | "none";

export const ANSWER_WORDS: Record<AnswerLook, string> = {
  free: "Free",
  maybe: "Maybe",
  busy: "Busy",
  none: "Not answered",
};

/** What a tap turns an answer into: free, maybe, busy, then back to no answer. */
export function nextAnswer(current: Answer | undefined): Answer | null {
  if (current === "free") return "maybe";
  if (current === "maybe") return "busy";
  return current === "busy" ? null : "free";
}

export function AnswerGlyph({ answer }: { answer: AnswerLook }) {
  if (answer === "free") return <CheckIcon />;
  if (answer === "maybe") return <TildeIcon />;
  if (answer === "busy") return <CrossIcon />;
  return null;
}

/** The small swatch. Decorative: always put the word beside it. */
export function AnswerMark({ answer }: { answer: AnswerLook }) {
  return (
    <span className="tile answer-mark" data-look={answer} aria-hidden="true">
      <AnswerGlyph answer={answer} />
    </span>
  );
}

const LOOKS: AnswerLook[] = ["free", "maybe", "busy", "none"];

export function AnswerLegend() {
  return (
    <ul className="legend" aria-label="Key">
      {LOOKS.map((look) => (
        <li key={look}>
          <AnswerMark answer={look} />
          {ANSWER_WORDS[look]}
        </li>
      ))}
    </ul>
  );
}

/** Heat step for `data-heat`: 0 only for nobody, 5 only for everybody. Print the count as well. */
export function heatLevel(canCome: number, total: number): 0 | 1 | 2 | 3 | 4 | 5 {
  if (canCome <= 0) return 0;
  const share = canCome / total;
  if (share >= 1) return 5;
  if (share >= 0.75) return 4;
  if (share >= 0.5) return 3;
  return share >= 0.25 ? 2 : 1;
}
