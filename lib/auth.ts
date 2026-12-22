import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const SESSION_COOKIE = "admin_session";
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const MIN_PASSWORD_LENGTH = 12;
const MAX_FAILURES_PER_MINUTE = 10;

const sha256 = (value: string) => createHash("sha256").update(value).digest();
const safeEqual = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b));

/** Ikut memakai password, sehingga mengganti password otomatis mengeluarkan semua sesi lama. */
function getSessionKey() {
  const { ADMIN_TOKEN, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_TOKEN || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < MIN_PASSWORD_LENGTH) return null;
  return `${ADMIN_TOKEN}:${ADMIN_PASSWORD}`;
}

const sign = (expiresAt: string, key: string) => createHmac("sha256", key).update(expiresAt).digest("base64url");

export function hasValidToken(request: Request, token: string) {
  return safeEqual(request.headers.get("authorization") ?? "", `Bearer ${token}`);
}

export async function hasSession() {
  const key = getSessionKey();
  const [expiresAt, signature] = (await cookies()).get(SESSION_COOKIE)?.value.split(".") ?? [];
  if (!key || !expiresAt || !signature) return false;
  return safeEqual(signature, sign(expiresAt, key)) && Number(expiresAt) > Date.now();
}

let recentFailures: number[] = [];

/** Membuat sesi bila password benar; selain itu mengembalikan pesan kesalahan. */
export async function startSession(password: string) {
  const key = getSessionKey();
  if (!key) return `ADMIN_TOKEN dan ADMIN_PASSWORD (minimal ${MIN_PASSWORD_LENGTH} huruf) belum diatur di server`;

  const now = Date.now();
  recentFailures = recentFailures.filter((time) => now - time < 60_000);
  if (recentFailures.length >= MAX_FAILURES_PER_MINUTE) return "Terlalu banyak percobaan. Tunggu satu menit.";
  if (!safeEqual(password, process.env.ADMIN_PASSWORD!)) {
    recentFailures.push(now);
    return "Password salah";
  }

  const expiresAt = String(now + SESSION_SECONDS * 1000);
  (await cookies()).set(SESSION_COOKIE, `${expiresAt}.${sign(expiresAt, key)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: SESSION_SECONDS,
    path: "/",
  });
  return null;
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}
