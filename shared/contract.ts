import { z } from "zod";

/** Limits shared by the forms and the API. The API is the one that enforces them. */
export const LIMITS = {
  title: 100,
  description: 1000,
  location: 200,
  name: 40,
  dates: 62,
  hours: 23,
  days: 14,
  participants: 100,
} as const;

export const PARTS = ["morning", "afternoon", "evening"] as const;
export type Part = (typeof PARTS)[number];

export const isoDate = z.iso.date();

/** "2027-01-03" for a whole day, "2027-01-03/evening" for part of one. */
export const slotKey = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(\/(morning|afternoon|evening))?$/)
  .refine((key) => isoDate.safeParse(key.slice(0, 10)).success, "Not a real date");
export type SlotKey = string;

export const answer = z.enum(["free", "maybe", "busy"]);
export type Answer = z.infer<typeof answer>;

/** A slot missing from the record has not been answered. That is not the same as busy. */
export const answers = z
  .record(slotKey, answer)
  .refine((a) => Object.keys(a).length <= LIMITS.dates * PARTS.length, "Too many answers");
export type Answers = z.infer<typeof answers>;

/** Roughly how long it takes. null means the host has not decided. */
export const duration = z
  .discriminatedUnion("unit", [
    z.object({ unit: z.literal("hours"), value: z.int().min(1).max(LIMITS.hours) }),
    z.object({ unit: z.literal("days"), value: z.int().min(1).max(LIMITS.days) }),
  ])
  .nullable();
export type Duration = z.infer<typeof duration>;

export const granularity = z.enum(["day", "parts"]);
export type Granularity = z.infer<typeof granularity>;

/** Something a person can see: not only spaces, control, invisible or Braille blank characters. */
const visible = /[^\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u;

const title = z.string().trim().min(1).max(LIMITS.title).regex(visible, "Needs some visible text");
const description = z.string().trim().max(LIMITS.description);
const location = z.string().trim().max(LIMITS.location);
const dates = z
  .array(isoDate)
  .min(1)
  .max(LIMITS.dates)
  .transform((d) => [...new Set(d)].sort());

export const participantName = z
  .string()
  .trim()
  .min(1)
  .max(LIMITS.name)
  .regex(visible, "Needs some visible text");

export const createEventInput = z.object({
  title,
  description: description.default(""),
  location: location.default(""),
  duration: duration.default(null),
  granularity,
  dates,
  hostName: participantName,
});
export type CreateEventInput = z.input<typeof createEventInput>;

/** Granularity is fixed once people can answer. */
export const updateEventInput = z
  .object({ title, description, location, duration, dates })
  .partial();
export type UpdateEventInput = z.input<typeof updateEventInput>;

export const participantInput = z.object({ name: participantName, answers });
export type ParticipantInput = z.input<typeof participantInput>;

/** The first slot of the chosen window, or null to reopen the event. */
export const finalInput = z.object({ slot: slotKey.nullable() });
export type FinalInput = z.input<typeof finalInput>;

export type EventDetails = {
  id: string;
  title: string;
  description: string;
  location: string;
  duration: Duration;
  granularity: Granularity;
  /** Sorted, unique ISO dates. */
  dates: string[];
  finalSlot: SlotKey | null;
  createdAt: string;
};

export type Participant = {
  id: string;
  name: string;
  isHost: boolean;
  /** Only slots that are still on offer. */
  answers: Answers;
};

export type EventView = {
  event: EventDetails;
  /** Host first, then in the order people joined. */
  participants: Participant[];
  /** The participant the bearer token belongs to, or null. */
  me: string | null;
};

/** Returned once, when an event is created or someone joins. The token is never shown again. */
export type Joined = { eventId: string; participantId: string; token: string };

export type ErrorCode =
  | "invalid"
  | "unauthorised"
  | "forbidden"
  | "not_found"
  | "name_taken"
  | "event_full"
  | "final"
  | "rate_limited"
  | "internal";

export type ErrorBody = {
  error: { code: ErrorCode; message: string; fields?: Record<string, string> };
};
