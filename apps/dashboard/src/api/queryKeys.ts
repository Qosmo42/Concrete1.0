/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { TicketFilters } from "./types";

/** Central TanStack Query keys. Realtime invalidation relies on the shared prefixes. */
export const qk = {
  config: ["auth", "config"] as const,
  me: ["auth", "me"] as const,
  tickets: {
    all: ["tickets"] as const,
    list: (f: TicketFilters) => ["tickets", "list", f] as const,
  },
  ticket: (id: string) => ["ticket", id] as const,
  messages: (id: string) => ["ticket", id, "messages"] as const,
  events: (id: string) => ["ticket", id, "events"] as const,
  customers: ["customers"] as const,
  staff: ["staff"] as const,
  teams: ["teams"] as const,
  roles: ["roles"] as const,
  categories: ["categories"] as const,
  customerList: (q: string, page: number) => ["customers", "list", q, page] as const,
  customer: (id: string) => ["customers", "detail", id] as const,
  trends: (days: number) => ["analytics", "trends", days] as const,
  audit: (page: number) => ["audit", page] as const,
  settings: ["settings"] as const,
  integrations: ["integrations"] as const,
  apiKeys: ["api-keys"] as const,
  webhooks: ["webhooks"] as const,
  deliveries: (id: string) => ["webhooks", "deliveries", id] as const,
  sessions: ["auth", "sessions"] as const,
  overview: ["analytics", "overview"] as const,
  notifications: ["notifications"] as const,
};
