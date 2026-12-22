import type { SlotKey } from "../../../shared/contract.ts";
import type { RankedWindow } from "../../../shared/rank.ts";
import { longWindow } from "../../lib/dates.ts";
import { heatLevel } from "../../ui/Answer.tsx";
import { Button } from "../../ui/Button.tsx";
import { Disclosure } from "../../ui/Disclosure.tsx";
import { Card } from "../../ui/Surface.tsx";
import { exceptions, verdict } from "./verdict.ts";
import { canCome, ShortList, total, Who } from "./Who.tsx";

type RankingProps = {
  ranked: RankedWindow[];
  nameOf: (id: string) => string;
  /** Given to the host while the event is open. */
  onFinal?: ((slot: SlotKey) => void) | undefined;
};

/** Every date, best first. A row says how many and who is missing; opening it names everyone. */
export function Ranking({ ranked, nameOf, onFinal }: RankingProps) {
  const anyAnswers = ranked.some((window) => window.unanswered.length < total(window));
  const renderWindow = (window: RankedWindow) => {
    const [slot = ""] = window.slots;
    const date = longWindow(window.slots);
    const count = canCome(window);
    return (
      <li key={slot}>
        <Disclosure
          open={anyAnswers && window === ranked[0]}
          summary={
            <>
              <span className="tile count-tile" data-heat={heatLevel(count, total(window))}>
                <span aria-hidden="true">
                  {count}/{total(window)}
                </span>
              </span>
              <span className="best-date-title">
                <strong>{date}</strong>
                <span className="visually-hidden">
                  , {count} of {total(window)} can come.{" "}
                </span>
                <span className="best-date-hint">{exceptions(window, nameOf)}</span>
              </span>
            </>
          }
        >
          <Who window={window} nameOf={nameOf} />
          {onFinal && (
            <div>
              <Button onClick={() => onFinal(slot)}>
                Make final<span className="visually-hidden">: {date}</span>
              </Button>
            </div>
          )}
        </Disclosure>
      </li>
    );
  };
  // Before anyone answers the order means nothing, so the list stays folded.
  return (
    <ShortList
      key={String(anyAnswers)}
      items={ranked}
      limit={anyAnswers ? 5 : 0}
      noun="dates"
      render={renderWindow}
      className="rows"
    />
  );
}

type BestDatesProps = RankingProps & {
  /** The ranking counts answers that have not been saved. */
  unsaved: boolean;
};

export function BestDates({ unsaved, ...ranking }: BestDatesProps) {
  return (
    <Card as="section" aria-labelledby="best-dates" className="stack">
      <h2 id="best-dates" tabIndex={-1}>
        Best dates
      </h2>
      <p>{verdict(ranking.ranked)}</p>
      {unsaved && <p className="field-hint">Counts answers you have not saved yet.</p>}
      <Ranking {...ranking} />
    </Card>
  );
}
