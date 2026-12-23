import dotenv from "dotenv";

dotenv.config();

const list = (value, fallback = []) =>
  (value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .length
    ? (value || "").split(",").map((item) => item.trim()).filter(Boolean)
    : fallback;

export const isProduction = process.env.NODE_ENV === "production";

const port = Number(process.env.PORT) || 5000;
const apiUrl = process.env.API_URL || `http://localhost:${port}`;

export const env = {
  port,
  nodeEnv: process.env.NODE_ENV || "development",
  apiUrl,
  clientUrl: process.env.CLIENT_URL || "http://localhost:3000",

  mongoUri: process.env.MONGODB_URI || "",
  dbName: process.env.DB_NAME || "krishihaat",
  mongoTx: process.env.MONGODB_TX === "true",

  betterAuthSecret: process.env.BETTER_AUTH_SECRET || "dev-only-secret-change-me",
  betterAuthUrl: process.env.BETTER_AUTH_URL || apiUrl,
  jwtSecret: process.env.JWT_SECRET || "dev-only-jwt-secret-change-me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  trustedOrigins: list(process.env.TRUSTED_ORIGINS, [
    "http://localhost:3000",
    "http://localhost:5000",
  ]),

  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",

  // The deployed client and API are separate sites (different Vercel
  // projects), so production cookies must be SameSite=None + Secure to travel
  // on cross-site requests. A stale env value must not silently downgrade them
  // to Lax, which makes the browser drop the session cookie.
  cookieSameSite: isProduction ? "none" : process.env.COOKIE_SAMESITE || "lax",
  cookieSecure: process.env.COOKIE_SECURE === "true" || isProduction,

  ssl: {
    isLive: process.env.SSL_IS_LIVE === "true",
    storeId: process.env.SSL_STORE_ID || "",
    storePassword: process.env.SSL_STORE_PASSWORD || "",
    successUrl: process.env.SSL_SUCCESS_URL || `${apiUrl}/api/payment/success`,
    failUrl: process.env.SSL_FAIL_URL || `${apiUrl}/api/payment/fail`,
    cancelUrl: process.env.SSL_CANCEL_URL || `${apiUrl}/api/payment/cancel`,
    ipnUrl: process.env.SSL_IPN_URL || `${apiUrl}/api/payment/ipn`,
  },

  geminiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",

  imgbbKey: process.env.IMGBB_API_KEY || "",
};

export const allowedOrigins = [...new Set([env.clientUrl, ...env.trustedOrigins])];

export function assertProductionSecrets() {
  if (!isProduction) return;
  const missing = [];
  if (!process.env.MONGODB_URI) missing.push("MONGODB_URI");
  if (!process.env.BETTER_AUTH_SECRET || env.betterAuthSecret.startsWith("dev-only"))
    missing.push("BETTER_AUTH_SECRET");
  if (!process.env.JWT_SECRET || env.jwtSecret.startsWith("dev-only")) missing.push("JWT_SECRET");
  if (missing.length) {
    throw new Error(`Missing required production environment variables: ${missing.join(", ")}`);
  }
}
