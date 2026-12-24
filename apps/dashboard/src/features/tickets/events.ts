/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { TicketEvent } from "../../api/types";

const LABELS: Record<string, string> = {
  created: "created the ticket",
  claimed: "claimed the ticket",
  unclaimed: "released the ticket",
  closed: "closed the ticket",
  reopened: "reopened the ticket",
  note_added: "added an internal note",
  customer_replied: "The customer replied",
};

function humanize(s: string): string {
  return s.replace(/[_.]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** Who did it: "Staff", "System", "API key"... (names are not part of the events payload). */
export function actorLabel(e: Pick<TicketEvent, "actorType">): string {
  switch (e.actorType) {
    case "user":
      return "Staff";
    case "apiKey":
      return "API key";
    case "discord":
      return "Discord staff";
    case "system":
      return "System";
    default:
      return humanize(e.actorType);
  }
}

export function describeEvent(e: Pick<TicketEvent, "type" | "data" | "actorType">): string {
  const who = actorLabel(e);
  if (e.type === "customer_replied") return LABELS.customer_replied ?? "The customer replied";
  if (e.type === "assigned") {
    const d = e.data as { userId?: string | null; teamId?: string | null };
    const parts: string[] = [];
    if (d.userId) parts.push("assigned it to a staff member");
    else if (d.userId === null && d.teamId == null) parts.push("unassigned it");
    if (d.teamId) parts.push("moved it to a team");
    return `${who} ${parts.join(" and ") || "changed the assignment"}`;
  }
  if (e.type === "updated") {
    const keys = Object.keys(e.data).filter((k) => k !== "change");
    const bits = keys.map((k) => {
      const v = e.data[k];
      return typeof v === "string" || typeof v === "number"
        ? `${k} → ${String(v).toLowerCase()}`
        : k;
    });
    return `${who} updated ${bits.join(", ") || "the ticket"}`;
  }
  if (e.type === "reopened") {
    const s = (e.data as { status?: string }).status;
    return `${who} reopened the ticket${s ? ` (${s.toLowerCase().replace(/_/g, " ")})` : ""}`;
  }
  const label = LABELS[e.type];
  return label ? `${who} ${label}` : `${who}: ${humanize(e.type).toLowerCase()}`;
}
