import { type KeyboardEvent, type SubmitEvent, useEffect, useRef, useState } from "react";
import { type Answer, LIMITS, participantName, type SlotKey } from "../../../shared/contract.ts";
import { ANSWER_WORDS, AnswerGlyph, AnswerMark, nextAnswer } from "../../ui/Answer.tsx";
import { Button } from "../../ui/Button.tsx";
import { Field, TextInput } from "../../ui/Field.tsx";
import { Card, Notice } from "../../ui/Surface.tsx";
import { applyChanges, findMe } from "./draft.ts";
import { SlotGrid, slotsOf } from "./SlotGrid.tsx";
import type { EventState, EventStore } from "./store.ts";

const MARK_ALL = [
  { answer: "free", label: "Free" },
  { answer: "maybe", label: "Maybe" },
  { answer: "busy", label: "Busy" },
  { answer: null, label: "Clear" },
] as const;

type MyAnswersProps = {
  state: EventState & { loaded: NonNullable<EventState["loaded"]> };
  store: EventStore;
  slots: SlotKey[];
  dirty: boolean;
};

export function MyAnswers({ state, store, slots, dirty }: MyAnswersProps) {
  const { draft, problem, busy } = state;
  const { view } = state.loaded;
  const { event } = view;
  const me = findMe(view);
  const [missingName, setMissingName] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const painting = useRef<Answer | null>(null);

  const name = draft.name ?? me?.name ?? "";
  const answers = applyChanges(me?.answers ?? {}, draft.changes);
  const aboutName = problem && (problem.code === "name_taken" || "name" in problem.fields);
  const nameError = missingName
    ? "Enter your name so the others know who you are."
    : aboutName
      ? (problem.fields["name"] ?? problem.message)
      : undefined;

  // However the name came to be refused, put the person where they can fix it.
  useEffect(() => {
    if (nameError) nameInput.current?.focus();
  }, [nameError, problem]);

  const unanswered = !me && Object.keys(answers).length === 0;

  /** The keyboard's Done key should not join with nothing marked: go on to the calendar instead. */
  function handleNameKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || !unanswered || !name.trim()) return;
    event.preventDefault();
    const grid = event.currentTarget.form?.querySelector('[role="grid"]');
    grid?.querySelector<HTMLElement>('[data-paint][tabindex="0"]')?.focus();
  }

  function paint(key: string, isStart: boolean) {
    const keys = slotsOf(event, key);
    // The first slot moves on one answer, and a drag carries that answer to the rest.
    if (isStart) {
      const [first, ...others] = keys.map((slot) => answers[slot]);
      painting.current = nextAnswer(others.every((other) => other === first) ? first : undefined);
    }
    store.paint(keys, painting.current);
  }

  async function handleSubmit(submit: SubmitEvent<HTMLFormElement>) {
    submit.preventDefault();
    if (!participantName.safeParse(name).success) {
      setMissingName(true);
      nameInput.current?.focus();
      return;
    }
    const unsaved = await store.save();
    // The Save button goes once there is nothing to save, and must not take the focus with it.
    if (!unsaved && document.activeElement === document.body) {
      heading.current?.focus({ preventScroll: true });
    }
  }

  return (
    <Card as="section" aria-labelledby="my-answers" className="event-answers">
      <form className="stack" onSubmit={(submit) => void handleSubmit(submit)} noValidate>
        <h2 id="my-answers" tabIndex={-1} ref={heading}>
          {me ? "Your answers" : "When can you make it?"}
        </h2>
        <Field label="Your name" error={nameError}>
          {(control) => (
            <TextInput
              {...control}
              ref={nameInput}
              value={name}
              maxLength={LIMITS.name}
              autoComplete="given-name"
              enterKeyHint={unanswered ? "next" : "done"}
              onKeyDown={handleNameKey}
              onChange={(change) => {
                setMissingName(false);
                store.setName(change.target.value);
              }}
            />
          )}
        </Field>
        <fieldset className="field">
          <legend className="field-label">Mark all as</legend>
          <div className="mark-all">
            {MARK_ALL.map(({ answer, label }) => (
              <Button key={label} onClick={() => store.paint(slots, answer)}>
                <AnswerMark answer={answer ?? "none"} />
                {label}
              </Button>
            ))}
          </div>
        </fieldset>
        <p className="field-hint">
          {event.granularity === "parts"
            ? "Or tap a time: free, maybe, busy, clear. Tap a day for all of it, or drag sideways over several."
            : "Or tap a day: free, maybe, busy, clear. Drag sideways to mark several."}
        </p>
        <SlotGrid
          event={event}
          label="Your answers"
          onPaint={paint}
          slot={(key) => {
            const look = answers[key] ?? "none";
            return {
              look,
              label: look === "none" ? "not answered" : ANSWER_WORDS[look].toLowerCase(),
              children: <AnswerGlyph answer={look} />,
            };
          }}
        />
        <div
          className="save-bar"
          data-pinned={dirty || undefined}
          data-joined={me ? true : undefined}
        >
          <div className="save-bar-inner">
            <Notice tone="alert">{problem && !aboutName && problem.message}</Notice>
            {(dirty || !me) && (
              <div className="save-bar-row">
                {dirty && <p className="save-bar-state">Unsaved changes</p>}
                <Button type="submit" variant="primary" busy={busy}>
                  Save
                </Button>
              </div>
            )}
          </div>
        </div>
      </form>
    </Card>
  );
}
