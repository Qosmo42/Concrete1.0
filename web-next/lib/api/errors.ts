import type { ApiErrorBody } from "../types";

/** An error response from the Fog Mode API (or the embedded mock validator). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = "ApiError";
    this.status = status;
    this.code = body.code;
    this.field = body.field;
  }
}

/** Thrown internally when the real API cannot be reached or returns non-JSON. */
export class UnavailableError extends Error {
  constructor(message = "Fog Mode API unavailable") {
    super(message);
    this.name = "UnavailableError";
  }
}
