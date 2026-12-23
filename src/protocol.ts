/**
 * What Mariner's update API and the poller must agree on. This is a copy of the
 * wire contract in mariner's `packages/core/src/protocol.ts` and `live.ts`: when
 * Mariner's contract changes, change these to match.
 */

/** The request header that carries the shared token. */
export const TOKEN_HEADER = "x-mariner-token";

/** How often the poller sends values, by default, in milliseconds; the stale timeout is twice this. */
export const DEFAULT_POLL_INTERVAL = 30_000;

/** The metric that drives an Object's dot. */
export const UP = "up";

/** The metrics that give a Link its bandwidth: the percentage in use each way. */
export const BW_UP = "bw-up";
export const BW_DOWN = "bw-down";

/** A value as Mariner holds it, with an optional unit. */
export interface LiveValue {
  readonly value: number | string | boolean;
  readonly unit?: string;
  readonly colour?: string;
  readonly stale?: boolean;
}

/** A metric as an update sends it: with its unit, or as the plain value. */
export type LiveInput = LiveValue | LiveValue["value"];

/** One update: for each Object's or Link's id, its metrics' new values by name. */
export type LiveBatch = Readonly<Record<string, Readonly<Record<string, LiveInput>>>>;

/** The reply to an update: each id it could not apply, with why. The rest were applied. */
export interface LiveReply {
  readonly rejected: readonly { readonly id: string; readonly reason: "unknown id" }[];
}
