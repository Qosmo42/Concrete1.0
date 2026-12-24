/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

export const TICKET_STATUSES = [
  "OPEN",
  "PENDING",
  "WAITING_FOR_USER",
  "RESOLVED",
  "CLOSED",
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const MESSAGE_SOURCES = ["DISCORD", "DASHBOARD", "API", "INTEGRATION"] as const;
export type MessageSource = (typeof MESSAGE_SOURCES)[number];

export const AUTHOR_TYPES = ["CUSTOMER", "STAFF", "SYSTEM", "API_CLIENT"] as const;
export type AuthorType = (typeof AUTHOR_TYPES)[number];

export const DELIVERY_STATUSES = ["PENDING", "DELIVERED", "FAILED", "NOT_APPLICABLE"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
