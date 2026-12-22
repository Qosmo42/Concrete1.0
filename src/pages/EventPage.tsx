import { useEffect, useState, useSyncExternalStore } from "react";
import type { SlotKey } from "../../shared/contract.ts";
import { rankWindows, slotsFor } from "../../shared/rank.ts";
import { isRemembered } from "../lib/identity.ts";
import { Button, ButtonLink } from "../ui/Button.tsx";
import { Disclosure } from "../ui/Disclosure.tsx";
import { Card, Notice, Page } from "../ui/Surface.tsx";
import { BestDates, Ranking } from "./event/BestDates.tsx";
import { focusOn } from "./event/ConfirmDialog.tsx";
import { Details } from "./event/Details.tsx";
import { findMe, isDirty, VISITOR, withDraft } from "./event/draft.ts";
import "./event/event.css";
import { FinalDate } from "./event/FinalDate.tsx";
import { HostControls } from "./event/HostControls.tsx";
import { IdentityDialog } from "./event/IdentityDialog.tsx";
import { MyAnswers } from "./event/MyAnswers.tsx";
import { People } from "./event/People.tsx";
import { ShareButton, ShareGroup, ShareSelf } from "./event/Share.tsx";
import { createEventStore, type EventState, type EventStore } from "./event/store.ts";
import { Toast } from "./event/Toast.tsx";

export function EventPage({ eventId }: { eventId: string }) {
  const [store] = useState(() => createEventStore(eventId));
  const state = useSyncExternalStore(store.subscribe, store.getState);

  useEffect(() => {
    void store.refresh();
    const onFocus = () => {
      if (document.visibilityState === "visible") void store.refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("hashchange", store.takeLink);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("hashchange", store.takeLink);
    };
  }, [store]);

  if (state.loaded) {
    return <Ready eventId={eventId} state={{ ...state, loaded: state.loaded }} store={store} />;
  }
  return <NotReady state={state} store={store} />;
}

function NotReady({ state, store }: { state: EventState; store: EventStore }) {
  if (state.phase === "loading") {
    return (
      <Page width="narrow">
        <p role="status">Loading the event</p>
      </Page>
    );
  }
  const words = {
    deleted: ["Event deleted", "Its details and everyone's answers are gone."],
    missing: [
      "This event is not here",
      "The link may be incomplete, or the host may have deleted the event.",
    ],
    failed: ["The event would not load", state.problem?.message],
  } as const;
  const [title, text] = words[state.phase === "ready" ? "failed" : state.phase];
  return (
    <Page width="narrow">
      <div className="stack">
        {/* Whatever had focus has gone, so start again from the top. */}
        <h1 tabIndex={-1} ref={(heading) => heading?.focus()}>
          {title}
        </h1>
        <p>{text}</p>
        <div>
          {state.phase === "failed" ? (
            <Button variant="primary" onClick={() => void store.retryLoad()}>
              Try again
            </Button>
          ) : (
            <ButtonLink variant="primary" href="/new">
              Plan an event
            </ButtonLink>
          )}
        </div>
      </div>
    </Page>
  );
}

type ReadyProps = {
  eventId: string;
  state: EventState & { loaded: NonNullable<EventState["loaded"]> };
  store: EventStore;
};

function Ready({ eventId, state, store }: ReadyProps) {
  const { draft, loaded } = state;
  const { view, token } = loaded;
  const { event } = view;
  const me = findMe(view);
  const slots = slotsFor(event);
  const dirty = isDirty(draft, me, slots);
  const isFinal = event.finalSlot !== null;

  // Answers are closed while a date is final, so show only what is saved.
  const participants = isFinal ? view.participants : withDraft(view, draft);
  const ranked = rankWindows(event, participants);
  const finalWindow = ranked.find((window) => window.slots[0] === event.finalSlot);
  const names = new Map(view.participants.map((person) => [person.id, person.name]));
  names.set(VISITOR, draft.name?.trim() || "You");
  const nameOf = (id: string) => names.get(id) ?? "";
  const [finalError, setFinalError] = useState("");

  useEffect(() => {
    document.title = `${event.title} · Cally`;
  }, [event.title]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (leaving: BeforeUnloadEvent) => leaving.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function makeFinal(slot: SlotKey) {
    setFinalError("");
    // The host's own unsaved answers would be locked out by this, so they go first.
    const problem = (dirty && (await store.save())) || (await store.setFinal(slot));
    if (problem) setFinalError(problem.message);
    else focusOn("final-date");
  }

  async function reopen() {
    const problem = await store.setFinal(null);
    if (!problem) focusOn("best-dates");
    return problem;
  }

  // Nothing else matters until somebody else has the link.
  const shareFirst = view.participants.length === 1 && me !== null && !isFinal;
  const actions = (
    <div className="header-actions">
      {me?.isHost && <HostControls event={event} store={store} />}
      {!shareFirst && <ShareButton eventId={eventId} title={event.title} />}
    </div>
  );
  return (
    <Page headerAction={actions} width={isFinal ? "narrow" : "medium"}>
      <div className="event">
        <Details view={view} />
        <Notice>{state.notice}</Notice>
        {token && !isRemembered(eventId) && (
          <Notice>
            This browser is not letting Cally remember you. Your private link, further down, is the
            only way back after you close this page.
          </Notice>
        )}
        {state.stale && <Notice>Could not refresh. Other people may have changed answers.</Notice>}
        {finalWindow && (
          <FinalDate
            window={finalWindow}
            nameOf={nameOf}
            busy={state.busy}
            onReopen={me?.isHost ? reopen : undefined}
          />
        )}
        {isFinal && dirty && (
          <Notice>
            The host chose a date before you saved. Your changes are kept here in case they reopen
            the event.
          </Notice>
        )}
        {shareFirst && <ShareGroup eventId={eventId} title={event.title} />}
        {/* On a wide screen the people sit under your answers, so the two columns end together. */}
        <div className={isFinal ? "stack" : "event-columns"}>
          {!isFinal && <MyAnswers state={state} store={store} slots={slots} dirty={dirty} />}
          {!isFinal && (
            <div className="stack event-results">
              <Notice tone="alert">{finalError}</Notice>
              <BestDates
                ranked={ranked}
                nameOf={nameOf}
                unsaved={dirty}
                onFinal={me?.isHost ? (slot) => void makeFinal(slot) : undefined}
              />
            </div>
          )}
          <Card className="event-more">
            {isFinal && (
              <Disclosure summary={<strong>How the dates compared</strong>}>
                <Ranking ranked={ranked} nameOf={nameOf} />
              </Disclosure>
            )}
            <People view={view} slots={slots} store={store} />
            {token && me && <ShareSelf eventId={eventId} token={token} isHost={me.isHost} />}
          </Card>
        </div>
        <IdentityDialog eventId={eventId} choice={state.choice} store={store} />
        <Toast message={state.status} />
      </div>
    </Page>
  );
}
