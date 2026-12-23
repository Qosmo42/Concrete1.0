import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { env } from "./env.js";
import { getDb, getMongoClient } from "./db.js";

let auth = null;

/**
 * BetterAuth is created only after the Mongo connection is ready because the
 * adapter needs a live Db instance. The collection is explicitly named
 * `users` so it doubles as our business user collection (no duplicate user
 * collection is created).
 */
export function initAuth() {
  if (auth) return auth;

  const socialProviders = {};
  if (env.googleClientId && env.googleClientSecret) {
    socialProviders.google = {
      clientId: env.googleClientId,
      clientSecret: env.googleClientSecret,
      prompt: "select_account",
    };
  }

  auth = betterAuth({
    appName: "KrishiHaat",
    secret: env.betterAuthSecret,
    baseURL: env.betterAuthUrl,
    trustedOrigins: [
      ...env.trustedOrigins,
      // Vercel domains get unpredictable suffixes; CORS already trusts
      // *.vercel.app, so keep BetterAuth aligned in production.
      ...(env.nodeEnv === "production" ? ["https://*.vercel.app"] : []),
    ],
    database: mongodbAdapter(getDb(), {
      client: getMongoClient(),
      transaction: env.mongoTx,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 6,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    socialProviders,
    user: {
      modelName: "users",
      additionalFields: {
        role: { type: "string", defaultValue: "user", required: false, input: true },
        phone: { type: "string", required: false, input: true },
        district: { type: "string", required: false, input: true },
        address: { type: "string", required: false, input: true },
        farmName: { type: "string", required: false, input: true },
        isVerified: { type: "boolean", defaultValue: false, required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            // Never trust the client for the role: only "user" or "operator" are
            // allowed, and anything else (including "admin") becomes "user".
            const role = user.role === "operator" ? "operator" : "user";
            return { data: { ...user, role, isVerified: false } };
          },
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    // Callback errors (state_mismatch, access_denied, ...) land on the friendly
    // client page instead of a raw JSON 404 on the API domain.
    onAPIError: { errorURL: `${env.clientUrl}/auth/google/callback` },
    advanced: {
      defaultCookieAttributes: {
        sameSite: env.cookieSameSite,
        secure: env.cookieSecure,
      },
    },
  });

  return auth;
}

export function getAuth() {
  if (!auth) throw new Error("Auth is not initialized");
  return auth;
}
