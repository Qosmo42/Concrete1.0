/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { prisma } from "@openmodmail/database";
import { type Client, Routes } from "discord.js";
import { type Branding, imageHash, parseBranding } from "../logic/branding";
import { loadConfig } from "../config";
import { isHttpUrl, MAX_IMAGE_BYTES, resolveAssetUrl, sniffImage, toDataUri } from "../logic/image";
import { ActivityType } from "discord.js";
import { type BotStatus, parseStatus, renderStatusText } from "../logic/status";
import { log } from "../log";
import type { BotContext } from "./context";

const DEBOUNCE_MS = 10_000;
const FETCH_TIMEOUT_MS = 10_000;

let current: Branding = {};
export const getBranding = (): Branding => current;

async function download(
  rawUrl: string,
): Promise<{ buf: Buffer; mime: NonNullable<ReturnType<typeof sniffImage>> }> {
  const cfg = loadConfig();
  const url = resolveAssetUrl(rawUrl, cfg.appUrl, cfg.apiUrl);
  if (!isHttpUrl(url)) throw new Error("Branding image URL must be http(s)");
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Image download failed (${res.status})`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_IMAGE_BYTES) throw new Error("Image is larger than 8 MB");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_IMAGE_BYTES) throw new Error("Image is larger than 8 MB");
  const mime = sniffImage(buf);
  if (!mime) throw new Error("Branding URL is not a PNG, JPEG or GIF image");
  return { buf, mime };
}

async function applyImages(client: Client<true>, b: Branding): Promise<void> {
  if (b.logoUrl) {
    const { buf } = await download(b.logoUrl);
    await client.user.setAvatar(buf);
  }
  if (b.bannerUrl) {
    const { buf, mime } = await download(b.bannerUrl);
    await client.rest.patch(Routes.user(), { body: { banner: toDataUri(buf, mime) } });
  }
}

const ACTIVITY_TYPES = {
  custom: ActivityType.Custom,
  playing: ActivityType.Playing,
  watching: ActivityType.Watching,
  listening: ActivityType.Listening,
  competing: ActivityType.Competing,
} as const;

/** Set the bot's presence from workspace.settings.botStatus ("Status RPC": text, not Rich Presence). */
export async function applyStatus(ctx: BotContext): Promise<void> {
  const client = ctx.client;
  if (!client.isReady()) return;
  const ws = await prisma.workspace.findUnique({
    where: { id: ctx.workspaceId },
    select: { settings: true },
  });
  const raw = (ws?.settings as { botStatus?: unknown } | null)?.botStatus;
  const status: BotStatus = parseStatus(raw);
  const open = await prisma.ticket.count({
    where: { workspaceId: ctx.workspaceId, status: { not: "CLOSED" } },
  });
  const text = renderStatusText(status.text, { open, servers: client.guilds.cache.size });
  client.user.setPresence({
    status: status.state,
    activities: text
      ? [
          status.activity === "custom"
            ? { name: "Custom Status", type: ActivityType.Custom, state: text }
            : { name: text, type: ACTIVITY_TYPES[status.activity] },
        ]
      : [],
  });
}

let statusTimer: NodeJS.Timeout | undefined;
/** Refresh now and every 10 minutes so {open} stays roughly current. */
export function startStatus(ctx: BotContext): void {
  const run = () =>
    void applyStatus(ctx).catch((e: unknown) =>
      log.warn(`status update failed: ${e instanceof Error ? e.message : "unknown"}`),
    );
  run();
  statusTimer = setInterval(run, 10 * 60_000);
}
export function stopStatus(): void {
  if (statusTimer) clearInterval(statusTimer);
}

export async function applyBranding(ctx: BotContext): Promise<void> {
  const client = ctx.client;
  if (!client.isReady()) return;
  await applyStatus(ctx).catch((e: unknown) =>
    log.warn(`status update failed: ${e instanceof Error ? e.message : "unknown"}`),
  );
  const ws = await prisma.workspace.findUnique({
    where: { id: ctx.workspaceId },
    select: { branding: true },
  });
  const branding = parseBranding(ws?.branding);
  current = branding;
  const hash = imageHash(branding);

  const integ = await prisma.integration.findUnique({
    where: { workspaceId_type: { workspaceId: ctx.workspaceId, type: "discord" } },
  });
  const config = (
    integ?.config && typeof integ.config === "object" && !Array.isArray(integ.config)
      ? integ.config
      : {}
  ) as Record<string, unknown>;
  if (config.appliedBranding === hash) return;
  if (!branding.logoUrl && !branding.bannerUrl) return;

  try {
    await applyImages(client, branding);
    await prisma.integration.upsert({
      where: { workspaceId_type: { workspaceId: ctx.workspaceId, type: "discord" } },
      update: { config: { ...config, appliedBranding: hash }, lastError: null },
      create: {
        workspaceId: ctx.workspaceId,
        type: "discord",
        status: "CONNECTED",
        config: { appliedBranding: hash },
      },
    });
    log.info("applied bot branding");
  } catch (e) {
    const msg = `Branding update failed: ${e instanceof Error ? e.message : "unknown error"}`.slice(
      0,
      500,
    );
    log.warn(msg);
    await prisma.integration
      .upsert({
        where: { workspaceId_type: { workspaceId: ctx.workspaceId, type: "discord" } },
        update: { lastError: msg },
        create: {
          workspaceId: ctx.workspaceId,
          type: "discord",
          status: "CONNECTED",
          lastError: msg,
        },
      })
      .catch(() => undefined);
  }
}

let timer: NodeJS.Timeout | undefined;
/** Debounced trigger for `workspace.branding_updated`. */
export function scheduleBranding(ctx: BotContext): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(
    () => void applyBranding(ctx).catch((e: unknown) => log.error("branding failed", e)),
    DEBOUNCE_MS,
  );
}

export function cancelBranding(): void {
  if (timer) clearTimeout(timer);
}
