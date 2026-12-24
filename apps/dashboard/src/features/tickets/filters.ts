/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { TicketPriority, TicketStatus } from "@openmodmail/shared";
import { TICKET_PRIORITIES, TICKET_STATUSES } from "@openmodmail/shared";
import type { TicketFilters } from "../../api/types";

/** URL-backed filter state shared by Inbox and the Tickets table. */
export interface FilterState {
  q: string;
  /** "" = all, "active" = not closed/resolved, or a single status. */
  status: "" | "active" | TicketStatus;
  priority: "" | TicketPriority;
  /** "", "me", "unassigned" or a user id. */
  assignee: string;
  page: number;
}

export const ACTIVE_STATUSES: TicketStatus[] = ["OPEN", "PENDING", "WAITING_FOR_USER"];

export function parseFilters(
  params: URLSearchParams,
  defaults: Partial<FilterState> = {},
): FilterState {
  const status = params.get("status");
  const priority = params.get("priority");
  const page = Number(params.get("page") ?? "1");
  return {
    q: params.get("q") ?? defaults.q ?? "",
    status:
      status === "active" || (TICKET_STATUSES as readonly string[]).includes(status ?? "")
        ? (status as FilterState["status"])
        : (defaults.status ?? ""),
    priority: (TICKET_PRIORITIES as readonly string[]).includes(priority ?? "")
      ? (priority as TicketPriority)
      : "",
    assignee: params.get("assignee") ?? defaults.assignee ?? "",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** Writes only non-default values so URLs stay short. */
export function serializeFilters(
  f: FilterState,
  defaults: Partial<FilterState> = {},
): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.status !== (defaults.status ?? "")) p.set("status", f.status || "all");
  if (f.priority) p.set("priority", f.priority);
  if (f.assignee !== (defaults.assignee ?? "")) p.set("assignee", f.assignee || "any");
  if (f.page > 1) p.set("page", String(f.page));
  return p;
}

export function toApiFilters(f: FilterState, pageSize: number): TicketFilters {
  return {
    q: f.q.trim() || undefined,
    status: f.status === "active" ? ACTIVE_STATUSES : f.status ? [f.status] : undefined,
    priority: f.priority || undefined,
    assignee: f.assignee && f.assignee !== "any" ? f.assignee : undefined,
    page: f.page,
    pageSize,
  };
}
