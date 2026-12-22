import type { Answer, Answers, EventView, Participant, SlotKey } from "../../../shared/contract.ts";

/**
 * Unsaved work, held as differences from what the API last said. That way a refresh can replace the
 * event underneath without losing it. A null change clears an answer; a null name is unchanged.
 */
export type Draft = { name: string | null; changes: Record<SlotKey, Answer | null> };

export const EMPTY_DRAFT: Draft = { name: null, changes: {} };

/** Stands in for a visitor who has started answering but not joined yet. */
export const VISITOR = "visitor";

export const findMe = (view: EventView): Participant | null =>
  view.participants.find((p) => p.id === view.me) ?? null;

export function applyChanges(saved: Answers, changes: Draft["changes"]): Answers {
  const result: Answers = { ...saved };
  for (const [slot, value] of Object.entries(changes)) {
    if (value) result[slot] = value;
    else delete result[slot];
  }
  return result;
}

/** Changes to dates the host has since removed do not count: there is nothing left to save. */
export function isDirty(draft: Draft, me: Participant | null, slots: SlotKey[]): boolean {
  if (draft.name !== null && draft.name.trim() !== (me?.name ?? "")) return true;
  return slots.some(
    (slot) =>
      slot in draft.changes && (draft.changes[slot] ?? null) !== (me?.answers[slot] ?? null),
  );
}

/** What is still unsaved once `sent` has been saved, if the person carried on meanwhile. */
export function settle(current: Draft, sent: Draft): Draft {
  const changes = Object.entries(current.changes).filter(
    ([slot, value]) => !(slot in sent.changes) || sent.changes[slot] !== value,
  );
  return {
    name: current.name === sent.name ? null : current.name,
    changes: Object.fromEntries(changes),
  };
}

/** Everyone as they would be if the draft were saved now, for a live ranking. */
export function withDraft(view: EventView, draft: Draft): Participant[] {
  const me = findMe(view);
  if (me) {
    const answers = applyChanges(me.answers, draft.changes);
    return view.participants.map((p) => (p === me ? { ...me, answers } : p));
  }
  const answers = applyChanges({}, draft.changes);
  if (Object.keys(answers).length === 0) return view.participants;
  return [...view.participants, { id: VISITOR, name: "You", isHost: false, answers }];
}
