import { useRef, useState } from "react";
import type { Answer, Answers } from "../../shared/contract.ts";
import { rankWindows } from "../../shared/rank.ts";
import { longWindow } from "../lib/dates.ts";
import { Avatar } from "../ui/Avatar.tsx";
import { ANSWER_WORDS, AnswerGlyph, AnswerLegend, AnswerMark, nextAnswer } from "../ui/Answer.tsx";
import { ButtonLink } from "../ui/Button.tsx";
import { addDays, addMonths, monthOf, today } from "../ui/calendar.ts";
import { MonthGrid } from "../ui/MonthGrid.tsx";
import { Card, Page } from "../ui/Surface.tsx";
import { applyChanges } from "./event/draft.ts";

// Two weeks next month, so the example never goes out of date.
const month = addMonths(monthOf(today()), 1);
const dates = Array.from({ length: 14 }, (_, index) => addDays(`${month}-08`, index));
const LETTERS: Record<string, Answer> = { f: "free", m: "maybe", b: "busy" };

/** One letter per date: free, maybe, busy, or a dot for not answered. */
const answersFrom = (pattern: string): Answers =>
  Object.fromEntries(
    dates.flatMap((date, index) => {
      const answer = LETTERS[pattern[index] ?? ""];
      return answer ? [[date, answer]] : [];
    }),
  );

const FRIENDS = [
  { id: "Maya", answers: answersFrom("bbffmbbbfffmbb") },
  { id: "Tom", answers: answersFrom("fbbmfbbffbfbbm") },
  { id: "Priya", answers: answersFrom("bfbfbmfbbffbfb") },
];

/** The real calendar and the real ranking, with three made-up friends. */
function Example() {
  const [mine, setMine] = useState(() => answersFrom("bbfm..bb......"));
  const painting = useRef<Answer | null>(null);

  const people = [...FRIENDS, { id: "You", answers: mine }];
  const [best] = rankWindows({ dates, granularity: "day", duration: null }, people);

  function paint(date: string, isStart: boolean) {
    // A drag carries the first day's new answer to the rest.
    if (isStart) painting.current = nextAnswer(mine[date]);
    const answer = painting.current;
    setMine((old) => applyChanges(old, { [date]: answer }));
  }

  return (
    <Card as="section" className="example" aria-labelledby="example-title">
      <div>
        <h2 id="example-title">Dinner at Maya’s</h2>
        <p className="field-hint">
          An example. Tap a day to change your answer and watch the best date move.
        </p>
      </div>
      <AnswerLegend />
      <MonthGrid
        months={[month]}
        label="Your answers"
        day={(date) => {
          if (!dates.includes(date)) return null;
          const look = mine[date] ?? "none";
          return {
            look,
            label: ANSWER_WORDS[look].toLowerCase(),
            children: <AnswerGlyph answer={look} />,
          };
        }}
        onPaint={paint}
      />
      {best && (
        <div className="example-best">
          <p role="status">
            <span className="field-hint">Best date so far</span>
            <strong>{longWindow(best.slots)}</strong>
            <span>
              {best.everyone
                ? "Everyone can come"
                : `${best.free.length + best.maybe.length} of ${people.length} can come`}
            </span>
          </p>
          <ul className="legend" aria-label="Who can come">
            {people.map(({ id, answers }) => {
              const look = answers[best.slots[0] ?? ""] ?? "none";
              return (
                <li key={id}>
                  <Avatar seed={id} size={24} />
                  {id}
                  <AnswerMark answer={look} />
                  <span className="visually-hidden">: {ANSWER_WORDS[look].toLowerCase()}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}

export function HomePage() {
  return (
    <Page>
      <div className="home">
        <div className="home-pitch">
          <h1>Find the date that works for everyone</h1>
          <p className="lead">
            Offer some dates, send one link to the group chat, and see which day most people can
            make. Nobody has to sign up, including you.
          </p>
          <ButtonLink href="/new" variant="primary">
            Set up an event
          </ButtonLink>
          <p className="field-hint">
            Works for whole days, parts of the day and weekends away. Anyone with an event’s link
            can see its details, names and answers, so share it only with the people you are
            inviting.
          </p>
        </div>
        <Example />
      </div>
    </Page>
  );
}
