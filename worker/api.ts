import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  createEventInput,
  finalInput,
  participantInput,
  updateEventInput,
} from "../shared/contract.ts";
import type { Answers, EventDetails, Participant } from "../shared/contract.ts";
import { slotsFor, windowsFor } from "../shared/rank.ts";
import type { Offer } from "../shared/rank.ts";
import { ApiError, errorResponse, readBody } from "./http.ts";
import type { App } from "./http.ts";
import {
  addParticipant,
  createEvent,
  deleteEvent,
  deleteParticipant,
  loadEvent,
  saveEvent,
  toView,
  updateParticipant,
} from "./store.ts";
import type { StoredEvent } from "./store.ts";

const MAX_BODY_BYTES = 64 * 1024;
const EDIT_ATTEMPTS = 3;

function load(c: Context<App>, eventId: string): Promise<StoredEvent> {
  const token = /^Bearer +(\S+)$/i.exec(c.req.header("Authorization") ?? "")?.[1];
  return loadEvent(c.env.DB, eventId, token ?? null);
}

function requireMe({ me }: StoredEvent): Participant {
  if (!me) throw new ApiError("unauthorised", "This needs your private link for this event.");
  return me;
}

function requireHost(stored: StoredEvent): void {
  if (!requireMe(stored).isHost) throw new ApiError("forbidden", "Only the host can do this.");
}

function requireWindow(event: Offer): void {
  if (windowsFor(event).length > 0) return;
  if (event.granularity !== "day") {
    const message = "A length of 2 days or more needs whole days.";
    throw new ApiError("invalid", message, { duration: message });
  }
  const message = "There are not enough dates in a row for that length.";
  throw new ApiError("invalid", message, { dates: message });
}

/**
 * The submitted answers for slots on offer. Answers for dates the host has since removed are
 * dropped, so that a save cannot fail because of them. Anything else is a mistake.
 */
function answersOnOffer({ event, pastDates }: StoredEvent, submitted: Answers): Answers {
  const onOffer = new Set(slotsFor(event));
  const removed = new Set(slotsFor({ dates: pastDates, granularity: event.granularity }));
  const entries = Object.entries(submitted);
  if (entries.some(([slot]) => !onOffer.has(slot) && !removed.has(slot))) {
    const message = "Some answers are for times that are not on offer.";
    throw new ApiError("invalid", message, { answers: message });
  }
  return Object.fromEntries(entries.filter(([slot]) => onOffer.has(slot)));
}

/** Applies a host's edit to the event as it is now, trying again if another edit lands first. */
async function editEvent(
  c: Context<App>,
  eventId: string,
  edit: (event: EventDetails) => EventDetails,
): Promise<Response> {
  for (let attempt = 0; attempt < EDIT_ATTEMPTS; attempt++) {
    const stored = await load(c, eventId);
    requireHost(stored);
    const next = edit(stored.event);
    if (await saveEvent(c.env.DB, stored, next)) {
      return c.json(toView({ ...stored, event: next }));
    }
  }
  throw new Error("Gave up saving an event that kept changing");
}

/** The final slot to keep after an edit, or null when the edit removes the final window. */
function finalAfterEdit(before: EventDetails, after: Offer): string | null {
  const final = windowsFor(before).find(([first]) => first === before.finalSlot);
  const kept = windowsFor(after).some((window) => window.join() === final?.join());
  return kept ? before.finalSlot : null;
}

export const api = new Hono<App>();

api.use(async (c, next) => {
  await next();
  c.res.headers.set("Cache-Control", "no-store");
});

api.on("POST", "*", async (c, next) => {
  const key = c.req.header("CF-Connecting-IP") ?? "unknown";
  const { success } = await c.env.POST_LIMITER.limit({ key });
  if (!success) {
    c.header("Retry-After", "60");
    throw new ApiError("rate_limited", "Too many requests. Try again in a minute.");
  }
  await next();
});

api.use(
  bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: (c) => errorResponse(c, new ApiError("invalid", "That is too much to save."), 413),
  }),
);

api.post("/events", async (c) => {
  const { hostName, ...event } = await readBody(c, createEventInput);
  requireWindow(event);
  return c.json(await createEvent(c.env.DB, event, hostName), 201);
});

api.get("/events/:id", async (c) => c.json(toView(await load(c, c.req.param("id")))));

api.patch("/events/:id", async (c) => {
  const eventId = c.req.param("id");
  requireHost(await load(c, eventId));
  const patch = await readBody(c, updateEventInput);
  return editEvent(c, eventId, (event) => {
    const next = {
      ...event,
      title: patch.title ?? event.title,
      description: patch.description ?? event.description,
      location: patch.location ?? event.location,
      // null is a real value here: the host is not sure yet.
      duration: patch.duration === undefined ? event.duration : patch.duration,
      dates: patch.dates ?? event.dates,
    };
    requireWindow(next);
    return { ...next, finalSlot: finalAfterEdit(event, next) };
  });
});

api.put("/events/:id/final", async (c) => {
  const eventId = c.req.param("id");
  requireHost(await load(c, eventId));
  const { slot } = await readBody(c, finalInput);
  return editEvent(c, eventId, (event) => {
    if (slot !== null && !windowsFor(event).some(([first]) => first === slot)) {
      const message = "That date is not on offer.";
      throw new ApiError("invalid", message, { slot: message });
    }
    return { ...event, finalSlot: slot };
  });
});

api.delete("/events/:id", async (c) => {
  const stored = await load(c, c.req.param("id"));
  requireHost(stored);
  await deleteEvent(c.env.DB, stored.event.id);
  return c.body(null, 204);
});

api.post("/events/:id/participants", async (c) => {
  const stored = await load(c, c.req.param("id"));
  const { name, answers } = await readBody(c, participantInput);
  const kept = answersOnOffer(stored, answers);
  return c.json(await addParticipant(c.env.DB, stored.event.id, name, kept), 201);
});

api.put("/events/:id/participants/me", async (c) => {
  const eventId = c.req.param("id");
  const stored = await load(c, eventId);
  const me = requireMe(stored);
  const { name, answers } = await readBody(c, participantInput);
  const onOffer = new Set(slotsFor(stored.event));
  const hidden = Object.entries(me.answers).filter(([slot]) => !onOffer.has(slot));
  const next = { ...Object.fromEntries(hidden), ...answersOnOffer(stored, answers) };
  await updateParticipant(c.env.DB, eventId, me.id, name, next);
  return c.json(toView(await load(c, eventId)));
});

api.delete("/events/:id/participants/:participantId", async (c) => {
  const stored = await load(c, c.req.param("id"));
  const me = requireMe(stored);
  const participantId = c.req.param("participantId");
  if (!me.isHost && me.id !== participantId) {
    throw new ApiError("forbidden", "Only the host can remove someone else.");
  }
  const target = stored.participants.find((p) => p.id === participantId);
  if (!target) throw new ApiError("not_found", "That person is not part of this event.");
  if (target.isHost) {
    throw new ApiError("forbidden", "The host cannot leave. Delete the event instead.");
  }
  await deleteParticipant(c.env.DB, target.id);
  return c.body(null, 204);
});
