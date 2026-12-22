// Slows down password guessing: after too many failed logins for one
// IP + email pair, further attempts are refused until the window passes.
// Kept in memory: it resets on restart and is per process.

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;

const failures = new Map(); // key -> { count, resetAt }

const keyOf = (ip, email) => `${ip}|${email}`;

/** Returns the seconds to wait, or 0 when a login attempt is allowed. */
export function loginRetryAfter(ip, email) {
  const entry = failures.get(keyOf(ip, email));
  if (!entry || entry.resetAt <= Date.now()) return 0;
  return entry.count >= MAX_FAILURES ? Math.ceil((entry.resetAt - Date.now()) / 1000) : 0;
}

export function recordLoginFailure(ip, email) {
  const key = keyOf(ip, email);
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || entry.resetAt <= now) {
    failures.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(ip, email) {
  failures.delete(keyOf(ip, email));
}

// Drop expired entries so the map cannot grow forever.
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of failures) if (entry.resetAt <= now) failures.delete(key);
}, WINDOW_MS).unref();
