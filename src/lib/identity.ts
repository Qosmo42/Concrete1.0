import type { Joined } from "../../shared/contract.ts";

/** Holds tokens for this visit only, when the browser will not store them. */
const memory = new Map<string, string>();

const currentKey = (eventId: string) => `cally:${eventId}`;
/** A private link's token, waiting here while this browser already has one for the event. */
const linkKey = (eventId: string) => `cally:${eventId}:link`;

function read(key: string): string | null {
  const held = memory.get(key);
  if (held !== undefined) return held;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
}

function remove(key: string): void {
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing was stored.
  }
}

export const groupLink = (eventId: string) => `${location.origin}/e/${eventId}`;

export const privateLink = (eventId: string, token: string) => `${groupLink(eventId)}#key=${token}`;

export const getToken = (eventId: string) => read(currentKey(eventId));
export const getLinkToken = (eventId: string) => read(linkKey(eventId));

/** False when the token will be lost with this page, so the private link is the only way back. */
export const isRemembered = (eventId: string) => !memory.has(currentKey(eventId));

export function saveToken(eventId: string, token: string): void {
  write(currentKey(eventId), token);
}

/**
 * Store the token for an event just created and return where to send the host. Without storage the
 * token has to travel in the link, or the next page load would lose it.
 */
export function rememberCreated({ eventId, token }: Joined): string {
  saveToken(eventId, token);
  return isRemembered(eventId) ? groupLink(eventId) : privateLink(eventId, token);
}

/**
 * If the address is a private link, take its token and leave the safe group link in the address bar.
 * A token already here is not replaced: the link's one waits beside it until `adoptLinkToken` or
 * `dropLinkToken`, so a mistaken or malicious link cannot lock someone out, even across a reload.
 * Returns whether there was a new token to take.
 */
export function takeTokenFromAddress(eventId: string): boolean {
  if (!location.hash.startsWith("#key=")) return false;
  const token = location.hash.slice("#key=".length);
  history.replaceState(history.state, "", location.pathname + location.search);
  if (!/^[\w-]{16,200}$/.test(token)) return false;
  const current = getToken(eventId);
  if (current === token) return false;
  write(current ? linkKey(eventId) : currentKey(eventId), token);
  return true;
}

export const dropLinkToken = (eventId: string) => remove(linkKey(eventId));

export function adoptLinkToken(eventId: string, token: string): void {
  // In this order, so that closing the tab halfway loses neither.
  saveToken(eventId, token);
  dropLinkToken(eventId);
}

/** Drop a token the API rejected, unless another tab has already moved on to a different one. */
export function rejectToken(eventId: string, token: string): void {
  if (getToken(eventId) === token) remove(currentKey(eventId));
}

/** Forget this browser's identity, after leaving or deleting an event. */
export const forgetToken = (eventId: string) => remove(currentKey(eventId));
