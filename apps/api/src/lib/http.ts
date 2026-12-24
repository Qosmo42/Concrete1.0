/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { z, type ZodTypeAny } from "zod";
import { AppError } from "@openmodmail/core";

/** Parse untrusted input with a zod schema; failures become a consistent 400. */
export function parse<T extends ZodTypeAny>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) {
    throw new AppError(
      "bad_request",
      "Invalid request",
      r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    );
  }
  return r.data;
}

function toJson(schema: ZodTypeAny): Record<string, unknown> {
  const out = z.toJSONSchema(schema, {
    target: "openapi-3.0",
    io: "input",
    unrepresentable: "any",
  }) as Record<string, unknown>;
  delete out.$schema;
  return out;
}

/** OpenAPI metadata for a route. Validation itself is done with zod in the handler. */
type Security = Array<Record<string, string[]>>;
export function doc(
  tag: string,
  summary: string,
  opts: { body?: ZodTypeAny; secure?: boolean } = {},
): { tags: string[]; summary: string; security?: Security; body?: Record<string, unknown> } {
  const security: Security = [{ apiKey: [] }, { cookieAuth: [] }];
  return {
    tags: [tag],
    summary,
    ...(opts.secure === false ? {} : { security }),
    ...(opts.body ? { body: toJson(opts.body) } : {}),
  };
}

export const pageParams = (q: Record<string, unknown>) => ({
  page: Math.max(1, Number(q.page ?? 1) || 1),
  pageSize: Math.min(100, Math.max(1, Number(q.pageSize ?? 25) || 25)),
});
