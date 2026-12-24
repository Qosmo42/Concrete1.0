/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { Permission } from "@openmodmail/permissions";
import { forbidden } from "./errors";

/**
 * Who is performing an operation. Every service call takes an Actor so permissions and
 * tenancy are enforced in one place, regardless of which interface (Discord, dashboard, API) called.
 */
export interface Actor {
  kind: "user" | "apiKey" | "discord" | "system";
  workspaceId: string;
  permissions: readonly string[];
  name: string;
  /** Optional hidden name: customers see this instead of `name`; staff-only views keep the real name. */
  alias?: string;
  userId?: string;
  apiKeyId?: string;
  discordId?: string;
}

export const systemActor = (workspaceId: string): Actor => ({
  kind: "system",
  workspaceId,
  permissions: [],
  name: "System",
});

export function can(actor: Actor, permission: Permission): boolean {
  return actor.kind === "system" || actor.permissions.includes(permission);
}

export function authorize(actor: Actor, permission: Permission): void {
  if (!can(actor, permission)) throw forbidden(`Missing permission: ${permission}`);
}

export function actorRef(actor: Actor): { actorType: string; actorId: string | null } {
  return {
    actorType: actor.kind,
    actorId: actor.userId ?? actor.apiKeyId ?? actor.discordId ?? null,
  };
}
