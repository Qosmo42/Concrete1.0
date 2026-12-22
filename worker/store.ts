import { LIMITS } from "../shared/contract.ts";
import type {
  Answers,
  EventDetails,
  EventView,
  Granularity,
  Joined,
  Participant,
} from "../shared/contract.ts";
import { slotsFor } from "../shared/rank.ts";
import { ApiError } from "./http.ts";

/** One participant with their event. An event always has its host, so it always has a row. */
type Row = {
  id: string;
  title: string;
  description: string;
  location: string;
  duration: string | null;
  granularity: Granularity;
  dates: string;
  past_dates: string;
  final_slot: string | null;
  version: number;
  created_at: string;
  participant_id: string;
  name: string;
  is_host: number;
  answers: string;
  is_me: number;
};

/** Everything stored about an event. `participants` still has answers for dates off offer. */
export type StoredEvent = {
  event: EventDetails;
  pastDates: string[];
  version: number;
  participants: Participant[];
  me: Participant | null;
};

function base64url(bytes: Uint8Array): string {
  const base64 = btoa(String.fromCharCode(...bytes));
  return base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function randomToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function hash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return base64url(new Uint8Array(digest));
}

/** Names that look the same match: case, spacing and invisible characters do not count. */
function nameKey(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[\s\u2800]+/g, " ") // U+2800 is a blank that Unicode does not class as a space.
    .replace(/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "")
    .replace(/ +/g, " ")
    .trim()
    .toLowerCase();
}

export async function loadEvent(
  db: D1Database,
  eventId: string,
  token: string | null,
): Promise<StoredEvent> {
  const { results } = await db
    .prepare(
      `SELECT e.*, p.id AS participant_id, p.name, p.is_host, p.answers, p.token_hash IS ?2 AS is_me
       FROM events e JOIN participants p ON p.event_id = e.id
       WHERE e.id = ?1 ORDER BY p.is_host DESC, p.seq`,
    )
    .bind(eventId, token === null ? null : await hash(token))
    .all<Row>();
  const row = results[0];
  if (!row) throw new ApiError("not_found", "There is no event at this link.");

  const participants = results.map((p): Participant => ({
    id: p.participant_id,
    name: p.name,
    isHost: p.is_host === 1,
    answers: JSON.parse(p.answers),
  }));
  const myId = results.find((p) => p.is_me === 1)?.participant_id;
  return {
    event: {
      id: row.id,
      title: row.title,
      description: row.description,
      location: row.location,
      duration: row.duration === null ? null : JSON.parse(row.duration),
      granularity: row.granularity,
      dates: JSON.parse(row.dates),
      finalSlot: row.final_slot,
      createdAt: row.created_at,
    },
    pastDates: JSON.parse(row.past_dates),
    version: row.version,
    participants,
    me: participants.find((p) => p.id === myId) ?? null,
  };
}

/** What the API shows: the stored event without answers for dates off offer. */
export function toView({ event, participants, me }: StoredEvent): EventView {
  const onOffer = new Set(slotsFor(event));
  return {
    event,
    participants: participants.map((p) => ({
      ...p,
      answers: Object.fromEntries(Object.entries(p.answers).filter(([slot]) => onOffer.has(slot))),
    })),
    me: me?.id ?? null,
  };
}

export async function createEvent(
  db: D1Database,
  event: Omit<EventDetails, "id" | "finalSlot" | "createdAt">,
  hostName: string,
): Promise<Joined> {
  // Letters and digits only, because the page's route for /e/<id> accepts nothing else.
  const eventId = crypto.randomUUID().replaceAll("-", "");
  const participantId = crypto.randomUUID();
  const token = randomToken();
  await db.batch([
    db
      .prepare(
        `INSERT INTO events
           (id, title, description, location, duration, granularity, dates, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        eventId,
        event.title,
        event.description,
        event.location,
        event.duration && JSON.stringify(event.duration),
        event.granularity,
        JSON.stringify(event.dates),
        new Date().toISOString(),
      ),
    db
      .prepare(
        `INSERT INTO participants (id, event_id, name, name_key, token_hash, is_host, answers)
         VALUES (?, ?, ?, ?, ?, 1, '{}')`,
      )
      .bind(participantId, eventId, hostName, nameKey(hostName), await hash(token)),
  ]);
  return { eventId, participantId, token };
}

/** Saves an edit made to `stored`. False when someone else's edit got there first. */
export async function saveEvent(
  db: D1Database,
  stored: StoredEvent,
  next: EventDetails,
): Promise<boolean> {
  const known = new Set([...stored.pastDates, ...stored.event.dates]);
  for (const date of next.dates) known.delete(date);
  const { meta } = await db
    .prepare(
      `UPDATE events SET title = ?, description = ?, location = ?, duration = ?, dates = ?,
         past_dates = ?, final_slot = ?, version = version + 1
       WHERE id = ? AND version = ?`,
    )
    .bind(
      next.title,
      next.description,
      next.location,
      next.duration && JSON.stringify(next.duration),
      JSON.stringify(next.dates),
      JSON.stringify([...known]),
      next.finalSlot,
      next.id,
      stored.version,
    )
    .run();
  return meta.changes === 1;
}

export async function deleteEvent(db: D1Database, eventId: string): Promise<void> {
  await db.prepare("DELETE FROM events WHERE id = ?").bind(eventId).run();
}

/**
 * Runs a write that the database refuses when a date is final or the name is taken, and says which
 * it was, or throws `otherwise`. Both statements run in one transaction, so the reason is exact.
 */
async function writeParticipant(
  db: D1Database,
  write: D1PreparedStatement,
  eventId: string,
  participantId: string,
  name: string,
  otherwise: ApiError,
): Promise<void> {
  const [written, state] = await db.batch<{ final_slot: string | null; name_taken: number }>([
    write,
    db
      .prepare(
        `SELECT final_slot, EXISTS (
           SELECT 1 FROM participants WHERE event_id = ?1 AND name_key = ?2 AND id <> ?3
         ) AS name_taken
         FROM events WHERE id = ?1`,
      )
      .bind(eventId, nameKey(name), participantId),
  ]);
  if (written?.meta.changes === 1) return;
  const reason = state?.results[0];
  if (!reason) throw new ApiError("not_found", "There is no event at this link.");
  if (reason.final_slot !== null) {
    throw new ApiError("final", "The date is final, so answers are closed.");
  }
  if (reason.name_taken === 1) {
    throw new ApiError("name_taken", "Someone here already has that name.", {
      name: "Someone here already has that name.",
    });
  }
  throw otherwise;
}

export async function addParticipant(
  db: D1Database,
  eventId: string,
  name: string,
  answers: Answers,
): Promise<Joined> {
  const participantId = crypto.randomUUID();
  const token = randomToken();
  const insert = db
    .prepare(
      `INSERT INTO participants (id, event_id, name, name_key, token_hash, is_host, answers)
       SELECT ?1, id, ?3, ?4, ?5, 0, ?6 FROM events
       WHERE id = ?2 AND final_slot IS NULL
         AND (SELECT count(*) FROM participants WHERE event_id = ?2) < ?7
       ON CONFLICT (event_id, name_key) DO NOTHING`,
    )
    .bind(
      participantId,
      eventId,
      name,
      nameKey(name),
      await hash(token),
      JSON.stringify(answers),
      LIMITS.participants,
    );
  const full = new ApiError("event_full", `This event is full at ${LIMITS.participants} people.`);
  await writeParticipant(db, insert, eventId, participantId, name, full);
  return { eventId, participantId, token };
}

export async function updateParticipant(
  db: D1Database,
  eventId: string,
  participantId: string,
  name: string,
  answers: Answers,
): Promise<void> {
  const update = db
    .prepare(
      `UPDATE OR IGNORE participants SET name = ?, name_key = ?, answers = ?
       WHERE id = ? AND EXISTS (SELECT 1 FROM events WHERE id = event_id AND final_slot IS NULL)`,
    )
    .bind(name, nameKey(name), JSON.stringify(answers), participantId);
  const removed = new ApiError("unauthorised", "You are no longer part of this event.");
  await writeParticipant(db, update, eventId, participantId, name, removed);
}

/** Removes anyone but the host. */
export async function deleteParticipant(db: D1Database, participantId: string): Promise<void> {
  await db
    .prepare("DELETE FROM participants WHERE id = ? AND is_host = 0")
    .bind(participantId)
    .run();
}
