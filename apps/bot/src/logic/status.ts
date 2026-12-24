/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

/** Bot presence ("status") settings, stored in workspace.settings.botStatus. Pure helpers, no discord.js. */
export const PRESENCE_STATES = ["online", "idle", "dnd", "invisible"] as const;
export const ACTIVITY_KINDS = ["custom", "playing", "watching", "listening", "competing"] as const;

export interface BotStatus {
  state: (typeof PRESENCE_STATES)[number];
  activity: (typeof ACTIVITY_KINDS)[number];
  text: string;
}

export const DEFAULT_STATUS: BotStatus = {
  state: "online",
  activity: "custom",
  text: "DM me for support · {open} open threads",
};

export function parseStatus(raw: unknown): BotStatus {
  const r =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const state = PRESENCE_STATES.find((s) => s === r.state) ?? DEFAULT_STATUS.state;
  const activity = ACTIVITY_KINDS.find((a) => a === r.activity) ?? DEFAULT_STATUS.activity;
  const text = typeof r.text === "string" ? r.text.trim().slice(0, 128) : DEFAULT_STATUS.text;
  return { state, activity, text };
}

/** Replace {open} and {servers}; an empty result means "no activity line". */
export function renderStatusText(text: string, vars: { open: number; servers: number }): string {
  return text
    .replaceAll("{open}", String(vars.open))
    .replaceAll("{servers}", String(vars.servers))
    .trim()
    .slice(0, 128);
}
