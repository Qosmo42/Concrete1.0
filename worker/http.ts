import type { Context } from "hono";
import type { z } from "zod";
import type { ErrorBody, ErrorCode } from "../shared/contract.ts";

export type App = { Bindings: Env };

const STATUS = {
  invalid: 400,
  unauthorised: 401,
  forbidden: 403,
  not_found: 404,
  name_taken: 409,
  event_full: 409,
  final: 409,
  rate_limited: 429,
  internal: 500,
} as const satisfies Record<ErrorCode, number>;

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly fields: Record<string, string> | undefined;

  constructor(code: ErrorCode, message: string, fields?: Record<string, string>) {
    super(message);
    this.code = code;
    this.fields = fields;
  }
}

export function errorResponse(c: Context, error: ApiError, status?: 413): Response {
  const { code, message, fields } = error;
  const body: ErrorBody = { error: { code, message, ...(fields && { fields }) } };
  return c.json(body, status ?? STATUS[code]);
}

/** Reads and checks a JSON body. `fields` names each top-level field at fault. */
export async function readBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new ApiError("invalid", "The request body is not valid JSON.");
  }
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (field !== undefined) fields[String(field)] ??= issue.message;
  }
  throw new ApiError("invalid", "Some details need another look.", fields);
}
