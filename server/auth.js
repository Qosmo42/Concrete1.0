import { createRemoteJWKSet, jwtVerify } from "jose";
const keys = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);
const encode = new TextEncoder();
export class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function insist(
  condition,
  status = 400,
  message = "راجع البيانات المطلوبة.",
) {
  if (!condition) throw new Failure(status, message);
}
export async function sha(value) {
  const bytes = await crypto.subtle.digest("SHA-256", encode.encode(value));
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export async function verify(token, project, signer = keys) {
  try {
    const { payload: t } = await jwtVerify(token, signer, {
      algorithms: ["RS256"],
      audience: project,
      issuer: "https://securetoken.google.com/" + project,
      requiredClaims: [
        "iat",
        "exp",
        "auth_time",
        "sub",
        "email",
        "email_verified",
      ],
    });
    const now = Date.now() / 1000;
    if (
      typeof t.sub !== "string" ||
      !t.sub ||
      t.sub.length > 128 ||
      !Number.isFinite(t.iat) ||
      t.iat > now + 30 ||
      !Number.isFinite(t.auth_time) ||
      t.auth_time > now + 30 ||
      t.email_verified !== true ||
      t.firebase?.sign_in_provider !== "google.com" ||
      typeof t.email !== "string"
    )
      throw Error();
    const email = t.email.toLowerCase();
    return {
      uid: t.sub,
      email,
      name: String(t.name || t.email.split("@")[0]).slice(0, 100),
      authTime: t.auth_time,
    };
  } catch {
    throw new Failure(401, "سجّل الدخول بحساب Google من جديد.");
  }
}
export function randomHex(n) {
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export async function sameSecret(received, expected) {
  if (
    !received ||
    !expected ||
    typeof received !== "string" ||
    received.length > 256
  )
    return false;
  const [a, b] = await Promise.all([sha(received), sha(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export async function checkPin(env, pin, host) {
  if (env.ADMIN_PIN) return sameSecret(pin, env.ADMIN_PIN);
  if (!["127.0.0.1", "localhost"].includes(host) || !env.LOCAL_PIN_VERIFY)
    return false;
  if (!pin || typeof pin !== "string" || pin.length > 256) return false;
  const [salt, expected] = env.LOCAL_PIN_VERIFY.split(".");
  const key = await crypto.subtle.importKey(
    "raw",
    encode.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: encode.encode(salt),
      iterations: 100000,
    },
    key,
    256,
  );
  return sameSecret(
    Array.from(new Uint8Array(bits), (v) =>
      v.toString(16).padStart(2, "0"),
    ).join(""),
    expected,
  );
}
