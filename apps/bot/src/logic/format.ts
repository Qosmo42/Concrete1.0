/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { EMBED_DESCRIPTION_LIMIT, EMBED_FIELD_LIMIT, EMBED_TITLE_LIMIT, truncate } from "./limits";

/** Structurally compatible with Discord's APIEmbed so it can be sent as-is. */
export interface EmbedData {
  title?: string;
  description?: string;
  color?: number;
  author?: { name: string };
  footer?: { text: string; icon_url?: string };
  fields?: { name: string; value: string; inline?: boolean }[];
  timestamp?: string;
}

export interface AttachmentLike {
  filename: string;
  url: string;
}

export interface MirrorMessage {
  authorType: "CUSTOMER" | "STAFF" | "SYSTEM" | "API_CLIENT";
  source: "DISCORD" | "DASHBOARD" | "API" | "INTEGRATION" | "SYSTEM";
  isInternal: boolean;
  authorName: string | null;
  content: string;
  attachments: AttachmentLike[];
}

export const COLORS = {
  customer: 0x5865f2,
  staff: 0x57f287,
  note: 0xfee75c,
  system: 0x99aab5,
  closed: 0xed4245,
} as const;

const SOURCE_LABELS: Record<MirrorMessage["source"], string> = {
  DISCORD: "Discord",
  DASHBOARD: "Dashboard",
  API: "API",
  INTEGRATION: "Integration",
  SYSTEM: "System",
};
export const sourceLabel = (source: MirrorMessage["source"]): string => SOURCE_LABELS[source];

/** Markdown list of attachment links, or "" when there are none. */
export function attachmentLinks(attachments: readonly AttachmentLike[]): string {
  return attachments.map((a) => `[${a.filename.replace(/[[\]]/g, "")}](${a.url})`).join("\n");
}

function attachmentField(attachments: readonly AttachmentLike[]): EmbedData["fields"] {
  if (attachments.length === 0) return undefined;
  return [
    { name: "Attachments", value: truncate(attachmentLinks(attachments), EMBED_FIELD_LIMIT) },
  ];
}

/** Embed shown in the staff ticket channel for a message that did not originate there. */
export function formatMirrorEmbed(m: MirrorMessage): EmbedData {
  const name = m.authorName ?? (m.authorType === "CUSTOMER" ? "Customer" : "Staff");
  const description = truncate(m.content || "*(no text)*", EMBED_DESCRIPTION_LIMIT);
  const fields = attachmentField(m.attachments);
  const base: EmbedData = { description, ...(fields ? { fields } : {}) };
  if (m.isInternal) {
    return {
      ...base,
      color: COLORS.note,
      author: { name: truncate(`${name}`, EMBED_TITLE_LIMIT) },
      title: "Internal note",
      footer: { text: `Internal note · not sent to the customer · via ${sourceLabel(m.source)}` },
    };
  }
  if (m.authorType === "CUSTOMER") {
    return { ...base, color: COLORS.customer, author: { name: truncate(name, EMBED_TITLE_LIMIT) } };
  }
  if (m.authorType === "SYSTEM") {
    return { ...base, color: COLORS.system, author: { name: "System" } };
  }
  return {
    ...base,
    color: COLORS.staff,
    author: { name: truncate(name, EMBED_TITLE_LIMIT) },
    footer: { text: `Staff reply via ${sourceLabel(m.source)}` },
  };
}

/** Embed DM'd to the customer for a staff reply. */
export function formatCustomerDelivery(input: {
  staffName: string | null;
  content: string;
  attachments: readonly AttachmentLike[];
}): EmbedData {
  const fields = attachmentField(input.attachments);
  return {
    color: COLORS.staff,
    author: { name: truncate(input.staffName ?? "Support Team", EMBED_TITLE_LIMIT) },
    description: truncate(input.content || "*(attachment)*", EMBED_DESCRIPTION_LIMIT),
    ...(fields ? { fields } : {}),
  };
}

export function formatAcknowledgement(): EmbedData {
  return {
    color: COLORS.customer,
    title: "Message received",
    description:
      "Thanks for reaching out! Our team has been notified and will reply here shortly. You can keep sending messages to add details.",
  };
}

export function formatTicketOpenedEmbed(number: number, customerName: string): EmbedData {
  return {
    color: COLORS.customer,
    title: truncate(`Thread #${number}`, EMBED_TITLE_LIMIT),
    description: truncate(
      `Opened by **${customerName}**. Reply in this channel to answer the customer; use \`/note\` for internal notes.`,
      EMBED_DESCRIPTION_LIMIT,
    ),
  };
}

export function formatNotification(title: string, body: string): EmbedData {
  return {
    color: COLORS.note,
    title: truncate(title, EMBED_TITLE_LIMIT),
    ...(body ? { description: truncate(body, EMBED_DESCRIPTION_LIMIT) } : {}),
  };
}
