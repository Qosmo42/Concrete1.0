/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { z } from "zod";

const bool = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().optional(),
  APP_URL: z.string().url().default("http://localhost:8080"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  REGISTRATION_ENABLED: bool.prefault("true"),
  /** Optional SMTP for password-reset emails, e.g. smtps://user:pass@smtp.example.com:465 */
  SMTP_URL: z.string().optional(),
  SMTP_FROM: z.string().default("OpenModmail <no-reply@localhost>"),
  DISCORD_TOKEN: z.string().optional(),
  DISCORD_CLIENT_ID: z.string().optional(),
  DISCORD_CLIENT_SECRET: z.string().optional(),
  UPLOAD_DIR: z.string().default("./uploads"),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(8),
  ALLOW_PRIVATE_WEBHOOKS: bool.prefault("false"),
  /** Extra browser origins allowed to call the API with cookies (comma separated). */
  /** Number of reverse-proxy hops in front of the API (nginx = 1). Use 0 when exposed directly. */
  /** Max login/register/reset attempts per IP per minute. */
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
  ALLOWED_ORIGINS: z.string().default(""),
});

export type Env = z.infer<typeof schema>;

/** Validates process.env once at startup and fails fast with a readable message. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const withDefaults = {
    ...source,
    // Convenience for local development only; production must provide a real secret.
    SESSION_SECRET:
      source.SESSION_SECRET ??
      (source.NODE_ENV === "production" ? undefined : "dev-only-secret-change-me-0123456789abcdef"),
  };
  // Empty strings from docker-compose (e.g. DISCORD_TOKEN=) should count as unset.
  const cleaned = Object.fromEntries(Object.entries(withDefaults).filter(([, v]) => v !== ""));
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
