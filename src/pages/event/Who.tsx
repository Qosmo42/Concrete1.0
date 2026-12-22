import { Fragment, type ReactNode, useState } from "react";
import type { RankedWindow } from "../../../shared/rank.ts";
import { ANSWER_WORDS, type AnswerLook, AnswerMark } from "../../ui/Answer.tsx";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";

const ROWS = [
  ["free", "free"],
  ["maybe", "maybe"],
  ["busy", "busy"],
  ["unanswered", "none"],
] as const satisfies readonly (readonly [keyof RankedWindow, AnswerLook])[];

/** Beyond this, names fold away behind a count so a big group does not bury the dates. */
const MAX_NAMES = 12;

export const canCome = (window: RankedWindow) => window.free.length + window.maybe.length;

export const total = (window: RankedWindow) =>
  canCome(window) + window.busy.length + window.unanswered.length;

/** Who is free, maybe, busy and yet to answer for one window, by name. */
export function Who({ window, nameOf }: { window: RankedWindow; nameOf: (id: string) => string }) {
  return (
    <dl className="who">
      {ROWS.filter(([state]) => window[state].length > 0).map(([state, look]) => {
        const names = window[state].map((id, index) => (
          <Fragment key={id}>
            {index > 0 && <span className="visually-hidden">, </span>}
            <span className="who-name">
              <Avatar seed={id} size={20} />
              <bdi>{nameOf(id)}</bdi>
            </span>
          </Fragment>
        ));
        return (
          <div key={state}>
            <dt>
              <AnswerMark answer={look} />
              {ANSWER_WORDS[look]}
            </dt>
            <dd>
              {window[state].length <= MAX_NAMES ? (
                names
              ) : (
                <details>
                  <summary>{window[state].length} people</summary>
                  {names}
                </details>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

type ShortListProps<T> = {
  items: T[];
  limit: number;
  /** Completes "Show all 12 ...". */
  noun: string;
  render: (item: T) => ReactNode;
  className?: string;
};

/** The first few items, with a button for the rest. */
export function ShortList<T>({ items, limit, noun, render, className }: ShortListProps<T>) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ol className={className}>{(all ? items : items.slice(0, limit)).map(render)}</ol>
      {items.length > limit && (
        <Button variant="quiet" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${items.length} ${noun}`}
        </Button>
      )}
    </>
  );
}
