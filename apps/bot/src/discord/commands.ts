/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import {
  type Actor,
  assignTicket,
  claimTicket,
  closeTicket,
  findTicketByChannel,
  postStaffMessage,
  postSystemMessage,
  reopenTicket,
  unclaimTicket,
  updateTicket,
} from "@openmodmail/core";
import { prisma } from "@openmodmail/database";
import { TICKET_PRIORITIES, type TicketPriority } from "@openmodmail/shared";
import {
  type ChatInputCommandInteraction,
  type Guild,
  type GuildMember,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { log } from "../log";
import { buildActor } from "./actor";
import type { BotContext } from "./context";
import { friendlyError } from "./errors";

export const COMMAND_DEFINITIONS = [
  new SlashCommandBuilder().setName("claim").setDescription("Claim this thread"),
  new SlashCommandBuilder().setName("unclaim").setDescription("Release this thread"),
  new SlashCommandBuilder().setName("close").setDescription("Close this thread"),
  new SlashCommandBuilder().setName("reopen").setDescription("Reopen this thread"),
  new SlashCommandBuilder()
    .setName("note")
    .setDescription("Add an internal note (not sent to the customer)")
    .addStringOption((o) =>
      o.setName("content").setDescription("Note text").setRequired(true).setMaxLength(2000),
    ),
  new SlashCommandBuilder()
    .setName("priority")
    .setDescription("Set the thread priority")
    .addStringOption((o) =>
      o
        .setName("level")
        .setDescription("Priority level")
        .setRequired(true)
        .addChoices(...TICKET_PRIORITIES.map((p) => ({ name: p, value: p }))),
    ),
  new SlashCommandBuilder()
    .setName("assign")
    .setDescription("Assign this thread to a staff member")
    .addUserOption((o) => o.setName("user").setDescription("Staff member").setRequired(true)),
].map((c) => c.toJSON());

export async function registerGuildCommands(guild: Guild): Promise<void> {
  try {
    await guild.commands.set(COMMAND_DEFINITIONS);
  } catch (e) {
    log.error(`failed to register commands in guild ${guild.id}`, e);
  }
}

type Ticket = NonNullable<Awaited<ReturnType<typeof findTicketByChannel>>>;

const isPriority = (v: string): v is TicketPriority =>
  (TICKET_PRIORITIES as readonly string[]).includes(v);

async function run(
  ctx: BotContext,
  i: ChatInputCommandInteraction,
  actor: Actor,
  ticket: Ticket,
): Promise<string> {
  switch (i.commandName) {
    case "claim":
      await claimTicket(actor, ticket.id);
      return "You claimed this thread.";
    case "unclaim":
      await unclaimTicket(actor, ticket.id);
      return "Thread released.";
    case "close":
      await closeTicket(actor, ticket.id);
      await postSystemMessage(
        ctx.workspaceId,
        ticket.id,
        "Your modmail thread has been closed. Reply to open a new one.",
        true,
      );
      return "Thread closed.";
    case "reopen":
      await reopenTicket(actor, ticket.id);
      return "Thread reopened.";
    case "note":
      await postStaffMessage(actor, ticket.id, {
        content: i.options.getString("content", true),
        internal: true,
        source: "DISCORD",
        idempotencyKey: `discord:${i.id}`,
      });
      return "Internal note added.";
    case "priority": {
      const level = i.options.getString("level", true);
      if (!isPriority(level)) return "Unknown priority.";
      await updateTicket(actor, ticket.id, { priority: level });
      return `Priority set to **${level}**.`;
    }
    case "assign": {
      const target = i.options.getUser("user", true);
      const user = await prisma.user.findUnique({
        where: { discordId: target.id },
        select: { id: true },
      });
      if (!user)
        return "That person has no linked OpenModmail account (they need to link their Discord in the dashboard).";
      await assignTicket(actor, ticket.id, { userId: user.id });
      return `Assigned to <@${target.id}>.`;
    }
    default:
      return "Unknown command.";
  }
}

export async function handleCommand(
  ctx: BotContext,
  i: ChatInputCommandInteraction,
): Promise<void> {
  const reply = (content: string) =>
    i.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  try {
    const ticket = await findTicketByChannel(i.channelId);
    if (!ticket || !i.guild) {
      await reply("This command only works inside a modmail channel.");
      return;
    }
    const member: GuildMember = await i.guild.members.fetch(i.user.id);
    const actor = await buildActor(member, ctx.workspaceId);
    if (i.commandName === "claim" && !actor.userId) {
      await reply(
        "Link your Discord account to an OpenModmail user in the dashboard before claiming threads.",
      );
      return;
    }
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const text = await run(ctx, i, actor, ticket);
    await i.editReply({ content: text, allowedMentions: { parse: [] } });
  } catch (e) {
    if (!(e instanceof Error) || e.name !== "AppError")
      log.error(`command /${i.commandName} failed`, e);
    const content = friendlyError(e);
    if (i.deferred || i.replied) await i.editReply({ content }).catch(() => undefined);
    else await reply(content).catch(() => undefined);
  }
}
