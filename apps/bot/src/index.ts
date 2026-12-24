/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { RedisEventBus, ensureDefaultWorkspace, getEventBus, setEventBus } from "@openmodmail/core";
import { prisma } from "@openmodmail/database";
import { ChannelType, Client, Events, GatewayIntentBits, Partials } from "discord.js";
import { loadConfig } from "./config";
import { loadChannelCache } from "./discord/channelCache";
import { applyBranding, cancelBranding, startStatus, stopStatus } from "./discord/branding";
import { handleCategorySelect, handleFormSubmit } from "./discord/categories";
import { handleCommand, registerGuildCommands } from "./discord/commands";
import type { BotContext } from "./discord/context";
import { startDeliveryWorker } from "./discord/delivery";
import { handleCustomerDm } from "./discord/dm";
import { setIntegrationStatus, syncAllGuilds, syncGuild } from "./discord/guilds";
import { handleEvent } from "./discord/mirror";
import { handleStaffMessage } from "./discord/staffChannel";
import { log } from "./log";

const IDLE_LOG_MS = 5 * 60_000;

async function main(): Promise<void> {
  const config = loadConfig();
  if (config.redisUrl) setEventBus(new RedisEventBus(config.redisUrl));
  const workspace = await ensureDefaultWorkspace();

  const handles: { client?: Client } = {};
  let stopDelivery: (() => void) | undefined;

  let idleTimer: NodeJS.Timeout | undefined;
  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info(`${signal} received, shutting down`);
    if (idleTimer) clearInterval(idleTimer);
    stopDelivery?.();
    cancelBranding();
    stopStatus();
    await handles.client?.destroy();
    await prisma.$disconnect().catch(() => undefined);
    await getEventBus()
      .close()
      .catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  if (!config.token) {
    log.warn(
      "DISCORD_TOKEN is not set; the bot is idle. Set it in your environment and restart to connect.",
    );
    idleTimer = setInterval(() => log.warn("still idle: DISCORD_TOKEN is not set"), IDLE_LOG_MS);
    return;
  }

  const bot = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.DirectMessages,
    ],
    partials: [Partials.Channel, Partials.Message],
  });
  handles.client = bot;
  const ctx: BotContext = { client: bot, workspaceId: workspace.id };

  bot.once(Events.ClientReady, (ready) => {
    void (async () => {
      log.info(`connected as ${ready.user.tag} in ${ready.guilds.cache.size} guild(s)`);
      await syncAllGuilds(ctx, ready);
      await loadChannelCache();
      for (const guild of ready.guilds.cache.values()) await registerGuildCommands(guild);
      await getEventBus().subscribe((event) => handleEvent(ctx, event));
      stopDelivery = startDeliveryWorker(ctx);
      await applyBranding(ctx);
      startStatus(ctx);
    })().catch((e: unknown) => log.error("startup failed", e));
  });

  bot.on(Events.GuildCreate, (guild) => {
    void syncGuild(ctx, guild).then(() => registerGuildCommands(guild));
  });

  bot.on(Events.MessageCreate, (message) => {
    if (message.author.bot) return;
    void (async () => {
      if (message.channel.type === ChannelType.DM) await handleCustomerDm(ctx, message);
      else if (message.guildId) await handleStaffMessage(ctx, message);
    })().catch((e: unknown) => log.error("message handler failed", e));
  });

  bot.on(Events.InteractionCreate, (interaction) => {
    if (interaction.isChatInputCommand()) void handleCommand(ctx, interaction);
    else if (interaction.isStringSelectMenu()) void handleCategorySelect(ctx, interaction);
    else if (interaction.isModalSubmit()) void handleFormSubmit(ctx, interaction);
  });

  bot.on(Events.Error, (e) => log.error("discord client error", e));

  try {
    await bot.login(config.token);
  } catch (e) {
    log.error("Discord login failed (check DISCORD_TOKEN and intents)", e);
    await setIntegrationStatus(workspace.id, "ERROR", "Discord login failed").catch(
      () => undefined,
    );
    idleTimer = setInterval(() => log.warn("login failed; bot idle"), IDLE_LOG_MS);
  }
}

main().catch((e: unknown) => {
  log.error("fatal", e);
  process.exit(1);
});
