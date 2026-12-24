/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

export interface BotConfig {
  token: string;
  redisUrl: string;
  /** Public dashboard/API origin (APP_URL), used to recognise uploaded-file URLs. */
  appUrl: string;
  /** Where the bot can reach the API itself, e.g. http://api:3000 in Docker. */
  apiUrl: string;
}

/** Reads env. The token is never logged. DATABASE_URL is consumed by Prisma directly. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): BotConfig {
  return {
    token: (env.DISCORD_TOKEN ?? "").trim(),
    redisUrl: (env.REDIS_URL ?? "").trim(),
    appUrl: (env.APP_URL ?? "http://localhost:8080").trim(),
    apiUrl: (env.API_INTERNAL_URL ?? `http://localhost:${env.PORT ?? "3000"}`).trim(),
  };
}
