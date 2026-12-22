// Small helpers shared by the API routes.
import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, code, message = code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const notFound = (what) => new HttpError(404, 'not_found', `${what} not found`);

/** Validates input with a zod schema; responds 400 with the issues when it fails. */
export function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const error = new HttpError(400, 'invalid_request');
    error.details = result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message }));
    throw error;
  }
  return result.data;
}

// ── Reusable schemas ─────────────────────────────────────────────────────────

export const uuid = z.uuid();
// BigInt ids (messages, attachments) travel as strings in JSON.
export const bigintId = z.string().regex(/^\d{1,19}$/, 'must be a numeric id').transform(BigInt);
export const email = z.string().trim().toLowerCase().pipe(z.email().max(255));

export const idParams = z.object({ id: uuid });
export const bigintIdParams = z.object({ id: bigintId });

// ── Express wiring ───────────────────────────────────────────────────────────

/** JSON.stringify cannot handle BigInt: send BigInt values as strings. */
export function jsonReplacer(_key, value) {
  return typeof value === 'bigint' ? value.toString() : value;
}

export function notFoundHandler(req, res) {
  res.status(404).json({ error: 'not_found' });
}

// eslint-disable-next-line no-unused-vars -- Express needs 4 arguments to treat this as an error handler
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.code, message: err.message, details: err.details });
  }
  // Body parser errors: invalid JSON (400), body too large (413), ...
  if (err?.expose && err.status < 500) {
    return res.status(err.status).json({ error: err.type ?? 'invalid_request' });
  }
  console.error(`[API] ${req.method} ${req.originalUrl} failed:`, err);
  res.status(500).json({ error: 'internal_error' });
}
