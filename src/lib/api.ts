import type {
  CreateEventInput,
  ErrorBody,
  ErrorCode,
  EventView,
  FinalInput,
  Joined,
  ParticipantInput,
  UpdateEventInput,
} from "../../shared/contract.ts";

/** Long enough for a poor phone signal, short enough that a stuck save becomes an error. */
const TIMEOUT_MS = 20_000;

/** The only error these calls throw. "network" means no usable answer came back. */
export class ApiError extends Error {
  override name = "ApiError";
  readonly code: ErrorCode | "network";
  readonly fields: Record<string, string>;

  constructor(code: ErrorCode | "network", message: string, fields: Record<string, string> = {}) {
    super(message);
    this.code = code;
    this.fields = fields;
  }
}

function isErrorBody(body: unknown): body is ErrorBody {
  if (typeof body !== "object" || body === null || !("error" in body)) return false;
  const { error } = body;
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    "message" in error &&
    typeof error.message === "string"
  );
}

type Request = { method?: string; token?: string | null; body?: unknown };

async function request<T>(path: string, { method = "GET", token, body }: Request = {}): Promise<T> {
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (body !== undefined) headers.set("Content-Type", "application/json");

  let response: Response;
  let text: string;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    text = await response.text();
  } catch (cause) {
    const error = new ApiError(
      "network",
      "Could not reach Cally. Check your connection and retry.",
    );
    error.cause = cause;
    throw error;
  }

  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    // Not from our API: a captive portal or a proxy error page, for example.
    throw new ApiError("network", "Cally sent back something unexpected. Try again in a moment.");
  }
  if (!response.ok) {
    throw isErrorBody(parsed)
      ? new ApiError(parsed.error.code, parsed.error.message, parsed.error.fields)
      : new ApiError("internal", "Something went wrong. Try again in a moment.");
  }
  // The contract types both ends, so a successful body is trusted to match it.
  return parsed as T;
}

export const createEvent = (input: CreateEventInput) =>
  request<Joined>("/events", { method: "POST", body: input });

export const getEvent = (eventId: string, token: string | null) =>
  request<EventView>(`/events/${eventId}`, { token });

export const updateEvent = (eventId: string, token: string, input: UpdateEventInput) =>
  request<EventView>(`/events/${eventId}`, { method: "PATCH", token, body: input });

export const setFinal = (eventId: string, token: string, slot: FinalInput["slot"]) =>
  request<EventView>(`/events/${eventId}/final`, { method: "PUT", token, body: { slot } });

export const deleteEvent = (eventId: string, token: string) =>
  request<void>(`/events/${eventId}`, { method: "DELETE", token });

export const joinEvent = (eventId: string, input: ParticipantInput) =>
  request<Joined>(`/events/${eventId}/participants`, { method: "POST", body: input });

export const saveMine = (eventId: string, token: string, input: ParticipantInput) =>
  request<EventView>(`/events/${eventId}/participants/me`, { method: "PUT", token, body: input });

export const removeParticipant = (eventId: string, token: string, participantId: string) =>
  request<void>(`/events/${eventId}/participants/${participantId}`, { method: "DELETE", token });
