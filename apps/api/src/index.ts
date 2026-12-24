/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { loadEnv } from "@openmodmail/config";
import {
  RedisEventBus,
  ensureDefaultWorkspace,
  setEventBus,
  startMaintenance,
  startWebhookWorker,
} from "@openmodmail/core";
import { prisma } from "@openmodmail/database";
import { buildApp } from "./app";
import { attachRealtime } from "./realtime";

const env = loadEnv();
// Webhook delivery guards read this flag from the process environment.
if (env.ALLOW_PRIVATE_WEBHOOKS) process.env.ALLOW_PRIVATE_WEBHOOKS = "true";

const bus = env.REDIS_URL ? new RedisEventBus(env.REDIS_URL) : undefined;
if (bus) setEventBus(bus);

await ensureDefaultWorkspace();
const app = await buildApp(env);
const io = await attachRealtime(app);
const stopWebhooks = startWebhookWorker();
const stopMaintenance = startMaintenance();

await app.listen({ host: env.HOST, port: env.PORT });

async function shutdown(signal: string) {
  app.log.info(`${signal} received, shutting down`);
  stopWebhooks();
  stopMaintenance();
  io.close();
  await app.close();
  await bus?.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
