/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { isPermission, type Permission } from "@openmodmail/permissions";

/** How an integration proves who it is when it talks to OpenModmail. */
export type IntegrationAuth =
  | { kind: "bot-token" } // the Discord bot process, configured through environment variables
  | { kind: "api-key" } // external HTTP clients using `Authorization: Bearer omk_...`
  | { kind: "webhook-secret" }; // outgoing deliveries signed with an HMAC secret

export type ConnectionState = "CONNECTED" | "DISCONNECTED" | "ERROR" | "NOT_CONFIGURED";

export interface ConfigField {
  key: string;
  label: string;
  secret?: boolean;
  required?: boolean;
}

/**
 * Describes one way of connecting to OpenModmail. Adding an integration means registering a definition:
 * it declares its identity, how it authenticates, the permission scopes it may use, which domain events it
 * subscribes to and what configuration it needs. Runtime behaviour (the Discord client, webhook delivery)
 * lives in the apps; this package is the shared contract the API, dashboard and docs can rely on.
 */
export interface IntegrationDefinition {
  id: string;
  name: string;
  description: string;
  auth: IntegrationAuth;
  /** Upper bound of permissions this integration can ever hold. */
  scopes: readonly Permission[];
  /** Domain events delivered to the integration ("*" = all). */
  events: readonly string[];
  config: readonly ConfigField[];
}

export interface IntegrationStatus {
  id: string;
  state: ConnectionState;
  lastError?: string | null;
  updatedAt?: Date | null;
}

const registry = new Map<string, IntegrationDefinition>();

export function registerIntegration(def: IntegrationDefinition): void {
  if (!/^[a-z][a-z0-9-]{1,30}$/.test(def.id)) throw new Error(`Invalid integration id: ${def.id}`);
  if (registry.has(def.id)) throw new Error(`Integration already registered: ${def.id}`);
  const bad = def.scopes.find((s) => !isPermission(s));
  if (bad) throw new Error(`Integration ${def.id} declares unknown scope: ${bad}`);
  registry.set(def.id, Object.freeze({ ...def }));
}

export const getIntegration = (id: string) => registry.get(id);
export const listIntegrations = (): IntegrationDefinition[] => [...registry.values()];

/** Whether a scope may be granted to this integration (used when issuing API keys / webhooks). */
export function integrationAllowsScope(id: string, scope: string): boolean {
  const def = registry.get(id);
  return Boolean(def && def.scopes.some((s) => s === scope));
}

/** Maps a persisted status string to a ConnectionState, defaulting safely. */
export function toConnectionState(
  value: string | null | undefined,
  configured: boolean,
): ConnectionState {
  if (!configured) return "NOT_CONFIGURED";
  return value === "CONNECTED" || value === "ERROR" ? value : "DISCONNECTED";
}

// ---- Built-in integrations ---------------------------------------------------------------------

registerIntegration({
  id: "discord",
  name: "Discord",
  description: "Users open tickets by DMing the bot; staff reply from Discord ticket channels.",
  auth: { kind: "bot-token" },
  scopes: [
    "tickets.read",
    "tickets.reply",
    "tickets.note",
    "tickets.claim",
    "tickets.close",
    "tickets.assign",
    "customers.read",
  ],
  events: ["*"],
  config: [
    { key: "DISCORD_TOKEN", label: "Bot token", secret: true, required: true },
    { key: "DISCORD_CLIENT_ID", label: "Application ID", required: true },
    { key: "DISCORD_CLIENT_SECRET", label: "OAuth2 client secret", secret: true },
  ],
});

registerIntegration({
  id: "http-api",
  name: "HTTP API",
  description: "Scoped API keys for external applications (REST, /api/v1).",
  auth: { kind: "api-key" },
  scopes: [
    "tickets.read",
    "tickets.reply",
    "tickets.note",
    "tickets.close",
    "tickets.assign",
    "customers.read",
    "staff.read",
    "analytics.read",
  ],
  events: [],
  config: [],
});

registerIntegration({
  id: "webhooks",
  name: "Webhooks",
  description: "Signed HTTP callbacks for ticket and message events.",
  auth: { kind: "webhook-secret" },
  scopes: ["tickets.read"],
  events: [
    "ticket.created",
    "ticket.updated",
    "ticket.assigned",
    "ticket.closed",
    "ticket.deleted",
    "message.created",
  ],
  config: [{ key: "url", label: "Endpoint URL", required: true }],
});
