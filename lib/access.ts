import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { accessGateEnabled } from "./accessConfig";

const JAKARTA = "Asia/Jakarta";
const FAIL_LIMIT = 10;
const FAIL_WINDOW_MS = 10 * 60 * 1000;
const SUCCESS_LIMIT = 30;
const SUCCESS_WINDOW_MS = 60 * 60 * 1000;

interface WindowEntry {
  count: number;
  start: number;
}

const failures = new Map<string, WindowEntry>();
const successes = new Map<string, WindowEntry>();

function prune(map: Map<string, WindowEntry>, now: number, windowMs: number) {
  if (map.size < 500) return;
  for (const [key, entry] of map) {
    if (now - entry.start >= windowMs) map.delete(key);
  }
}

function current(
  map: Map<string, WindowEntry>,
  key: string,
  now: number,
  windowMs: number
): WindowEntry {
  const entry = map.get(key);
  if (!entry || now - entry.start >= windowMs) {
    return { count: 0, start: now };
  }
  return entry;
}

function bump(
  map: Map<string, WindowEntry>,
  key: string,
  now: number,
  windowMs: number
): WindowEntry {
  prune(map, now, windowMs);
  const entry = current(map, key, now, windowMs);
  const next = { count: entry.count + 1, start: entry.start };
  map.set(key, next);
  return next;
}

function retryAfter(start: number, now: number, windowMs: number): number {
  return Math.max(1, Math.ceil((start + windowMs - now) / 1000));
}

/** Tanggal hari ini (YYYY-MM-DD) menurut zona Asia/Jakarta. */
export function jakartaDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: JAKARTA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

/** 8 karakter pertama hex HMAC-SHA256(secret, tanggal). */
export function dailyAccessCode(
  secret: string,
  date: string = jakartaDate()
): string {
  return createHmac("sha256", secret).update(date).digest("hex").slice(0, 8);
}

function safeEqual(input: string, expected: string): boolean {
  const a = createHash("sha256").update(input).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export interface AccessInput {
  headers: Headers;
  ip: string;
  checkSuccessQuota?: boolean;
  /** Probe status tanpa header tidak dihitung sebagai kegagalan. */
  countMissing?: boolean;
}

export type AccessDecision =
  | { ok: true; codeKey: string }
  | {
      ok: false;
      status: 401 | 429 | 503;
      error: string;
      retryAfter?: number;
    };

export function verifyAccess({
  headers,
  ip,
  checkSuccessQuota = false,
  countMissing = true,
}: AccessInput): AccessDecision {
  const now = Date.now();

  if (!accessGateEnabled()) {
    return { ok: true, codeKey: "" };
  }

  const secret = (process.env.ACCESS_SECRET ?? "").trim();
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: "ACCESS_SECRET belum dikonfigurasi di server.",
    };
  }

  const failKey = `ip:${ip}`;
  const failure = current(failures, failKey, now, FAIL_WINDOW_MS);
  if (failure.count >= FAIL_LIMIT) {
    return {
      ok: false,
      status: 429,
      error: "Terlalu banyak percobaan kode akses. Coba lagi nanti.",
      retryAfter: retryAfter(failure.start, now, FAIL_WINDOW_MS),
    };
  }

  const provided = (headers.get("x-access-code") ?? "").trim();
  const date = jakartaDate(new Date(now));
  const expected = dailyAccessCode(secret, date);
  const valid = provided !== "" && safeEqual(provided, expected);
  if (!valid) {
    if (provided !== "" || countMissing) {
      bump(failures, failKey, now, FAIL_WINDOW_MS);
    }
    return {
      ok: false,
      status: 401,
      error: "Kode salah atau sudah kedaluwarsa",
    };
  }

  const digest = createHash("sha256").update(expected).digest("hex").slice(0, 16);
  const codeKey = `${date}:${digest}`;

  if (checkSuccessQuota) {
    const used = current(successes, codeKey, now, SUCCESS_WINDOW_MS);
    if (used.count >= SUCCESS_LIMIT) {
      return {
        ok: false,
        status: 429,
        error: "Batas 30 permintaan per jam untuk kode akses ini tercapai.",
        retryAfter: retryAfter(used.start, now, SUCCESS_WINDOW_MS),
      };
    }
  }

  return { ok: true, codeKey };
}

/** Dipanggil setelah respons AI sukses (HTTP 200) untuk menghitung kuota kode. */
export function recordAccessSuccess(codeKey: string): void {
  if (!codeKey) return;
  bump(successes, codeKey, Date.now(), SUCCESS_WINDOW_MS);
}
