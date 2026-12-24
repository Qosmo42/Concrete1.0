/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  keepPreviousData,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { listCategories, listStaff, listTeams } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import {
  assignTicket,
  claimTicket,
  closeTicket,
  getTicket,
  listMessages,
  listTicketEvents,
  listTickets,
  markTicketRead,
  reopenTicket,
  replyToTicket,
  retryMessage,
  unclaimTicket,
  updateTicket,
  type ReplyInput,
} from "../../api/tickets";
import type { Message, Ticket, TicketFilters, TicketPatch } from "../../api/types";

export const MESSAGE_PAGE = 50;

export const useTicketList = (filters: TicketFilters) =>
  useQuery({
    queryKey: qk.tickets.list(filters),
    queryFn: ({ signal }) => listTickets(filters, signal),
    placeholderData: keepPreviousData,
  });

export const useTicket = (id: string) =>
  useQuery({ queryKey: qk.ticket(id), queryFn: () => getTicket(id) });
export const useTicketEvents = (id: string) =>
  useQuery({ queryKey: qk.events(id), queryFn: () => listTicketEvents(id) });

/** Pages are newest-first; each "next" page is older. */
export function useTicketMessages(id: string) {
  return useInfiniteQuery({
    queryKey: qk.messages(id),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => listMessages(id, { before: pageParam, limit: MESSAGE_PAGE }),
    getNextPageParam: (last) => (last.length >= MESSAGE_PAGE ? last[0]?.id : undefined),
  });
}

/** Flatten infinite pages into one chronological, de-duplicated list. */
export function flattenMessages(
  data: InfiniteData<Message[], string | undefined> | undefined,
): Message[] {
  if (!data) return [];
  const seen = new Map<string, Message>();
  for (const page of [...data.pages].reverse()) for (const m of page) seen.set(m.id, m);
  return [...seen.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function appendMessage(qc: QueryClient, ticketId: string, message: Message): void {
  qc.setQueryData<InfiniteData<Message[], string | undefined>>(qk.messages(ticketId), (old) => {
    if (!old) return old;
    const [first = [], ...rest] = old.pages;
    if (first.some((m) => m.id === message.id)) return old;
    return { ...old, pages: [[...first, message], ...rest] };
  });
}

export function useStaffOptions(enabled: boolean) {
  return useQuery({ queryKey: qk.staff, queryFn: listStaff, enabled, staleTime: 60_000 });
}
export function useTeamOptions(enabled: boolean) {
  return useQuery({ queryKey: qk.teams, queryFn: listTeams, enabled, staleTime: 60_000 });
}
export function useCategoryOptions(enabled: boolean) {
  return useQuery({ queryKey: qk.categories, queryFn: listCategories, enabled, staleTime: 60_000 });
}

/** Mark a ticket read for the current user (called when it opens or a new message arrives). */
export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => markTicketRead(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.tickets.all }),
    retry: false,
  });
}

export function useTicketActions(ticketId: string) {
  const qc = useQueryClient();
  const settle = (t?: Ticket) => {
    if (t) qc.setQueryData(qk.ticket(ticketId), t);
    void qc.invalidateQueries({ queryKey: qk.tickets.all });
    void qc.invalidateQueries({ queryKey: qk.events(ticketId) });
    void qc.invalidateQueries({ queryKey: qk.overview });
  };
  return {
    update: useMutation({
      mutationFn: (p: TicketPatch) => updateTicket(ticketId, p),
      onSuccess: settle,
    }),
    claim: useMutation({ mutationFn: () => claimTicket(ticketId), onSuccess: settle }),
    unclaim: useMutation({ mutationFn: () => unclaimTicket(ticketId), onSuccess: settle }),
    close: useMutation({ mutationFn: () => closeTicket(ticketId), onSuccess: settle }),
    reopen: useMutation({ mutationFn: () => reopenTicket(ticketId), onSuccess: settle }),
    assign: useMutation({
      mutationFn: (to: { userId?: string | null; teamId?: string | null }) =>
        assignTicket(ticketId, to),
      onSuccess: settle,
    }),
    retry: useMutation({
      mutationFn: (messageId: string) => retryMessage(messageId),
      onSuccess: () => qc.invalidateQueries({ queryKey: qk.messages(ticketId) }),
    }),
  };
}

export function useSendReply(ticketId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, key }: { input: ReplyInput; key: string }) =>
      replyToTicket(ticketId, input, key),
    onSuccess: (message) => {
      appendMessage(qc, ticketId, message);
      void qc.invalidateQueries({ queryKey: qk.tickets.all });
    },
  });
}
