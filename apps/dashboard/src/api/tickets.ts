/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { api, buildQuery } from "./client";
import type {
  AttachmentInput,
  Message,
  Paginated,
  Ticket,
  TicketEvent,
  TicketFilters,
  TicketListItem,
  TicketPatch,
  UploadResult,
} from "./types";

const enc = encodeURIComponent;

export const listTickets = (f: TicketFilters = {}, signal?: AbortSignal) =>
  api<Paginated<TicketListItem>>("/tickets", {
    query: { ...f, status: f.status?.length ? f.status : undefined },
    signal,
  });

export const getTicket = (id: string) => api<Ticket>(`/tickets/${enc(id)}`);
export const updateTicket = (id: string, patch: TicketPatch) =>
  api<Ticket>(`/tickets/${enc(id)}`, { method: "PATCH", body: patch });
export const deleteTicket = (id: string) => api<void>(`/tickets/${enc(id)}`, { method: "DELETE" });

export const listMessages = (id: string, opts: { before?: string; limit?: number } = {}) =>
  api<Message[]>(`/tickets/${enc(id)}/messages`, { query: opts });
export const listTicketEvents = (id: string) => api<TicketEvent[]>(`/tickets/${enc(id)}/events`);

export interface ReplyInput {
  content: string;
  internal?: boolean;
  attachments?: AttachmentInput[];
}
/** `idempotencyKey` makes a retried send return the original message instead of duplicating it. */
export const replyToTicket = (
  id: string,
  input: ReplyInput,
  idempotencyKey: string = crypto.randomUUID(),
) =>
  api<Message>(`/tickets/${enc(id)}/reply`, {
    method: "POST",
    body: input,
    headers: { "idempotency-key": idempotencyKey },
  });

export const claimTicket = (id: string) =>
  api<Ticket>(`/tickets/${enc(id)}/claim`, { method: "POST" });
export const unclaimTicket = (id: string) =>
  api<Ticket>(`/tickets/${enc(id)}/unclaim`, { method: "POST" });
export const closeTicket = (id: string) =>
  api<Ticket>(`/tickets/${enc(id)}/close`, { method: "POST" });
export const reopenTicket = (id: string) =>
  api<Ticket>(`/tickets/${enc(id)}/reopen`, { method: "POST" });
export const assignTicket = (id: string, to: { userId?: string | null; teamId?: string | null }) =>
  api<Ticket>(`/tickets/${enc(id)}/assign`, { method: "POST", body: to });
export const markTicketRead = (id: string) =>
  api<{ ok: true }>(`/tickets/${enc(id)}/read`, { method: "POST" });
export const retryMessage = (messageId: string) =>
  api<{ ok: true }>(`/messages/${enc(messageId)}/retry`, { method: "POST" });

export function uploadFile(file: File): Promise<UploadResult> {
  const form = new FormData();
  form.append("file", file);
  return api<UploadResult>("/uploads", { method: "POST", body: form });
}

export { buildQuery };
