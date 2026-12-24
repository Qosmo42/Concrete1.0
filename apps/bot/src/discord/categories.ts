/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { prisma } from "@openmodmail/database";
import {
  ActionRowBuilder,
  type DMChannel,
  MessageFlags,
  ModalBuilder,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import {
  buildModalInputs,
  collectAnswers,
  decodeCustomId,
  encodeCustomId,
  modalTitle,
  parseFormFields,
} from "../logic/categories";
import { log } from "../log";
import type { BotContext } from "./context";
import { openTicket, pendingStore } from "./dm";
import { friendlyError } from "./errors";

const EXPIRED = "This request has expired. Please send your message again.";
const NOT_YOURS = "This menu belongs to someone else.";

const ephemeral = (content: string) => ({ content, flags: MessageFlags.Ephemeral }) as const;

async function loadCategory(ctx: BotContext, id: string) {
  const c = await prisma.category.findFirst({ where: { id, workspaceId: ctx.workspaceId } });
  return c ? { id: c.id, name: c.name, fields: parseFormFields(c.formFields) } : null;
}

export async function handleCategorySelect(
  ctx: BotContext,
  i: StringSelectMenuInteraction,
): Promise<void> {
  const parsed = decodeCustomId(i.customId);
  if (!parsed || parsed.kind !== "cat") return;
  try {
    if (parsed.userId !== i.user.id) return void (await i.reply(ephemeral(NOT_YOURS)));
    const pending = pendingStore.get(i.user.id);
    const categoryId = i.values[0];
    const category = categoryId ? await loadCategory(ctx, categoryId) : null;
    if (!pending || !category) return void (await i.reply(ephemeral(EXPIRED)));

    const formId =
      category.fields.length > 0 ? encodeCustomId("form", i.user.id, category.id) : null;
    if (formId) {
      const modal = new ModalBuilder().setCustomId(formId).setTitle(modalTitle(category.name));
      for (const f of buildModalInputs(category.fields)) {
        const input = new TextInputBuilder()
          .setCustomId(f.customId)
          .setLabel(f.label)
          .setPlaceholder(f.placeholder ?? "")
          .setRequired(f.required)
          .setStyle(f.paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
          .setMaxLength(1000);
        modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
      }
      await i.showModal(modal);
      return;
    }

    pendingStore.delete(i.user.id);
    await i.update({
      content: `Thanks! Opening your **${category.name}** thread…`,
      components: [],
    });
    await openTicket(
      ctx,
      pending,
      pending.messages,
      { category: { id: category.id, name: category.name } },
      i.channel?.isDMBased() ? (i.channel as DMChannel) : undefined,
    );
  } catch (e) {
    log.error("category select failed", e);
    await i.reply(ephemeral(friendlyError(e))).catch(() => undefined);
  }
}

export async function handleFormSubmit(ctx: BotContext, i: ModalSubmitInteraction): Promise<void> {
  const parsed = decodeCustomId(i.customId);
  if (!parsed || parsed.kind !== "form" || !parsed.categoryId) return;
  try {
    if (parsed.userId !== i.user.id) return void (await i.reply(ephemeral(NOT_YOURS)));
    const pending = pendingStore.get(i.user.id);
    const category = await loadCategory(ctx, parsed.categoryId);
    if (!pending || !category) return void (await i.reply(ephemeral(EXPIRED)));

    const answers = collectAnswers(category.fields, (id) => {
      try {
        return i.fields.getTextInputValue(id);
      } catch {
        return undefined;
      }
    });
    pendingStore.delete(i.user.id);
    const notice = { content: `Thanks! Opening your **${category.name}** thread…`, components: [] };
    if (i.isFromMessage()) await i.update(notice);
    else await i.reply(ephemeral(notice.content));
    await openTicket(ctx, pending, pending.messages, {
      category: { id: category.id, name: category.name },
      formFields: category.fields,
      answers,
    });
  } catch (e) {
    log.error("form submit failed", e);
    await i.reply(ephemeral(friendlyError(e))).catch(() => undefined);
  }
}
