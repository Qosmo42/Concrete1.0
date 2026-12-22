/** Base class for errors that are safe to show to API and MCP clients. */
export abstract class BoardError extends Error {
  abstract readonly code: "not_found" | "invalid" | "conflict";
}

export class NotFoundError extends BoardError {
  readonly code = "not_found";
}

export class InvalidInputError extends BoardError {
  readonly code = "invalid";
}

/** The data changed since the caller last saw it (for example, undoing a stale event). */
export class ConflictError extends BoardError {
  readonly code = "conflict";
}
