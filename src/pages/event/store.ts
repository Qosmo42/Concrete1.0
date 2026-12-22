import type {
  Answer,
  EventView,
  Participant,
  SlotKey,
  UpdateEventInput,
} from "../../../shared/contract.ts";
import { slotsFor } from "../../../shared/rank.ts";
import * as api from "../../lib/api.ts";
import { ApiError } from "../../lib/api.ts";
import {
  adoptLinkToken,
  dropLinkToken,
  forgetToken,
  saveToken,
  takeTokenFromAddress,
} from "../../lib/identity.ts";
import { shortDate, splitSlot } from "../../lib/dates.ts";
import { applyChanges, type Draft, EMPTY_DRAFT, findMe, settle } from "./draft.ts";
import { type Choice, type Fetched, fetchEvent, type Loaded } from "./load.ts";
import { isolate, nameList } from "./verdict.ts";

type Phase = "loading" | "failed" | "missing" | "deleted" | "ready";
export type EventState = {
  phase: Phase;
  /** Set once the event has loaded. */
  loaded: Loaded | null;
  /** Waiting for the visitor to say who they are. Nothing changes until they do. */
  choice: Choice | null;
  draft: Draft;
  busy: boolean;
  /** The last refresh failed, so other people's answers may be out of date. */
  stale: boolean;
  /** Polite news, such as a save. */
  status: string;
  /** Something about the person's own place in the event that they need to know. */
  notice: string;
  /** Why the event would not load, or why the last save failed. */
  problem: ApiError | null;
};

const LOST_PLACE =
  "You are no longer in this event. Your answers are still here: save them to join again.";

/** Say which dates the host has taken away from under unsaved answers, if any. */
function goneNotice(draft: Draft, view: EventView, before: SlotKey[]): string {
  const offered = new Set(slotsFor(view.event));
  const gone = before.filter((slot) => draft.changes[slot] && !offered.has(slot));
  const dates = [...new Set(gone.map((slot) => shortDate(splitSlot(slot).date)))];
  if (dates.length === 0) return "";
  const which = dates.length === 1 ? "it" : "them";
  return `The host has taken away ${nameList(dates)}, so your answer for ${which} was not saved.`;
}

const PERHAPS_YOU =
  "That name is taken. It may be you, if your first save got through before the connection dropped. " +
  "Ask the host to remove it, or join with a slightly different name.";

const MOVED_ON = new Set<ApiError["code"]>(["final", "unauthorised", "forbidden", "not_found"]);

export function createEventStore(eventId: string) {
  // Runs before the first paint, so the key never shows and cannot be copied from the address bar.
  takeTokenFromAddress(eventId);

  let state: EventState = {
    phase: "loading",
    loaded: null,
    choice: null,
    draft: EMPTY_DRAFT,
    busy: false,
    stale: false,
    status: "",
    notice: "",
    problem: null,
  };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<EventState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  /** Raised by every request and change, so a refresh that was overtaken is ignored. */
  let latest = 0;

  function receive({ view, token, rejected, choice }: Fetched) {
    const before = state.loaded && findMe(state.loaded.view);
    const me = findMe(view);
    let { draft, notice } = state;
    if (before && !me) {
      draft = {
        name: draft.name ?? before.name,
        changes: applyChanges(before.answers, draft.changes),
      };
      notice = LOST_PLACE;
    } else if (before && me && before.id !== me.id) {
      // Switched in another tab. One person's unsaved answers are not the other's.
      draft = EMPTY_DRAFT;
    } else if (rejected) {
      notice = me
        ? `That private link was not recognised. You are still here as ${isolate(me.name)}.`
        : "Cally did not recognise your private link for this event. You can still join below.";
    }
    // A name typed while joining is not a wish to rename whoever this turned out to be.
    if (me && me.id !== before?.id) {
      draft = { ...draft, name: null };
      if (!rejected) notice = "";
    }
    const gone = state.loaded && goneNotice(draft, view, slotsFor(state.loaded.view.event));
    if (gone && notice !== LOST_PLACE) notice = gone;
    set({ phase: "ready", loaded: { view, token }, choice, draft, notice, stale: false });
  }

  async function refresh(): Promise<void> {
    const request = ++latest;
    try {
      const result = await fetchEvent(eventId);
      if (request === latest) receive(result);
    } catch (problem) {
      if (!(problem instanceof ApiError)) throw problem;
      if (request !== latest) return;
      if (problem.code === "not_found") set({ phase: "missing", loaded: null });
      else if (state.phase === "loading" || state.phase === "failed")
        set({ phase: "failed", problem });
      else if (state.phase === "ready") set({ stale: true });
    }
  }

  /** Run one change at a time. Resolves to the error for the caller to show, or null. */
  async function change(action: (loaded: Loaded) => Promise<void>): Promise<ApiError | null> {
    const { loaded } = state;
    if (!loaded || state.busy) return new ApiError("internal", "Still saving. Try again shortly.");
    latest += 1;
    set({ busy: true, status: "" });
    try {
      await action(loaded);
      return null;
    } catch (problem) {
      if (!(problem instanceof ApiError)) throw problem;
      // The event moved on without this page: catch up, keeping the draft.
      if (MOVED_ON.has(problem.code)) await refresh();
      // Either the event has gone, which the page now says, or the person to remove already had.
      return problem.code === "not_found" ? null : problem;
    } finally {
      latest += 1;
      set({ busy: false });
    }
  }

  const show = (view: EventView, token: string | null, status: string) =>
    set({ loaded: { view, token }, status, stale: false });

  async function join(view: EventView, sent: Draft): Promise<void> {
    const name = (sent.name ?? "").trim();
    const answers = applyChanges({}, sent.changes);
    const { participantId, token } = await api.joinEvent(eventId, { name, answers });
    saveToken(eventId, token);
    // Shown from what was sent, so a failed refresh cannot look like a failed join.
    const me: Participant = { id: participantId, name, isHost: false, answers };
    const joined = { ...view, participants: [...view.participants, me], me: me.id };
    show(joined, token, "Saved. You are in.");
    set({ draft: settle(state.draft, sent), notice: "" });
  }

  async function save(): Promise<ApiError | null> {
    // A double tap: the first one will report back.
    if (state.busy) return null;
    const sent = state.draft;
    const lostConnection = state.problem?.code === "network";
    set({ problem: null });
    const offered = state.loaded ? slotsFor(state.loaded.view.event) : [];
    let joined = false;
    let problem = await change(async ({ view, token }) => {
      const me = findMe(view);
      if (!me || !token) {
        await join(view, sent);
        joined = true;
        return;
      }
      const name = (sent.name ?? me.name).trim();
      const answers = applyChanges(me.answers, sent.changes);
      show(await api.saveMine(eventId, token, { name, answers }), token, "Saved.");
      set({ draft: settle(state.draft, sent) });
    });
    if (lostConnection && problem?.code === "name_taken") {
      problem = new ApiError("name_taken", PERHAPS_YOU, { name: PERHAPS_YOU });
    }
    // Losing your place is explained by the notice, next to the answers it kept.
    set({ problem: problem?.code === "unauthorised" ? null : problem });
    // Joining returns only a token, and others may have joined or the dates changed meanwhile.
    if (joined) await refresh();
    if (!problem && state.loaded) {
      const notice = goneNotice(sent, state.loaded.view, offered);
      if (notice) set({ notice });
    }
    return problem;
  }

  /** A change only a recognised participant can make. */
  const changeAs = (action: (token: string, view: EventView) => Promise<void>) =>
    change(async ({ view, token }) => {
      if (token) await action(token, view);
    });

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    refresh,
    retryLoad() {
      set({ phase: "loading", problem: null });
      return refresh();
    },
    /** A private link opened in a tab already on this page changes the hash and nothing else. */
    takeLink() {
      if (takeTokenFromAddress(eventId)) void refresh();
    },
    /** Carry on as the person this browser already knew. */
    keepIdentity() {
      if (!state.choice) return;
      dropLinkToken(eventId);
      set({ choice: null, status: `You are still ${isolate(state.choice.me.name)}.` });
    },
    switchIdentity() {
      if (!state.choice?.loaded.token) return;
      const { loaded, them } = state.choice;
      latest += 1;
      adoptLinkToken(eventId, state.choice.loaded.token);
      const status = `You are now ${isolate(them.name)}.`;
      set({ choice: null, loaded, draft: EMPTY_DRAFT, notice: "", problem: null, status });
    },
    setName(name: string) {
      set({ draft: { ...state.draft, name }, status: "" });
    },
    paint(slots: SlotKey[], value: Answer | null) {
      const changes = { ...state.draft.changes };
      for (const slot of slots) changes[slot] = value;
      set({ draft: { ...state.draft, changes }, status: "" });
    },
    save,
    update: (input: UpdateEventInput) =>
      changeAs(async (token) => {
        show(await api.updateEvent(eventId, token, input), token, "Event updated.");
      }),
    setFinal: (slot: SlotKey | null) =>
      changeAs(async (token) => {
        const status = slot ? "The date is final." : "The event is open again.";
        show(await api.setFinal(eventId, token, slot), token, status);
      }),
    remove: ({ id, name }: Participant) =>
      changeAs(async (token, view) => {
        await api.removeParticipant(eventId, token, id);
        const participants = view.participants.filter((p) => p.id !== id);
        show({ ...view, participants }, token, `${isolate(name)} was removed.`);
      }),
    leave: (me: Participant) =>
      changeAs(async (token, view) => {
        await api.removeParticipant(eventId, token, me.id);
        forgetToken(eventId);
        const participants = view.participants.filter((p) => p.id !== me.id);
        show({ ...view, participants, me: null }, null, "You have left the event.");
        set({ draft: EMPTY_DRAFT, notice: "" });
      }),
    deleteEvent: () =>
      changeAs(async (token) => {
        await api.deleteEvent(eventId, token);
        forgetToken(eventId);
        set({ phase: "deleted", loaded: null });
      }),
  };
}

export type EventStore = ReturnType<typeof createEventStore>;
