/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useParams } from "react-router-dom";
import { Inbox } from "lucide-react";
import { EmptyState, Pagination, Skeleton, cx } from "@openmodmail/ui";
import { BackLink } from "../../components/BackLink";
import { ErrorBlock } from "../../components/QueryState";
import { toApiFilters } from "../../features/tickets/filters";
import { useTicketList } from "../../features/tickets/hooks";
import { TicketFiltersBar } from "../../features/tickets/TicketFiltersBar";
import { TicketListRow } from "../../features/tickets/TicketListItem";
import { TicketView } from "../../features/tickets/TicketView";
import { useFilterParams } from "../../features/tickets/useFilterParams";
import styles from "./Inbox.module.css";

const PAGE_SIZE = 25;
const DEFAULTS = { status: "active" } as const;

/** Master-detail inbox. On narrow screens the list and the conversation are separate screens. */
export default function InboxPage() {
  const { ticketId } = useParams();
  const { filters, setFilters, search } = useFilterParams(DEFAULTS);
  const list = useTicketList(toApiFilters(filters, PAGE_SIZE));
  const qs = search ? `?${search}` : "";

  return (
    <div className={cx(styles.inbox, ticketId && styles.hasTicket)}>
      <section className={styles.listPane} aria-label="Thread list">
        <div className={styles.listHead}>
          <TicketFiltersBar value={filters} onChange={setFilters} compact />
        </div>
        <div className={styles.listScroll}>
          {list.isPending ? (
            <ul className={styles.skeletons} aria-busy="true" aria-label="Loading threads">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i}>
                  <Skeleton width="100%" height={72} radius="var(--radius-md)" />
                </li>
              ))}
            </ul>
          ) : list.isError ? (
            <ErrorBlock
              error={list.error}
              onRetry={() => void list.refetch()}
              title="Couldn’t load threads"
            />
          ) : list.data.items.length === 0 ? (
            <EmptyState
              icon={<Inbox size={20} />}
              title="No threads match"
              description="Try a different filter, or wait for a new conversation."
            />
          ) : (
            <ul role="list" className={styles.items}>
              {list.data.items.map((t) => (
                <TicketListRow
                  key={t.id}
                  ticket={t}
                  to={`/inbox/${t.id}${qs}`}
                  selected={t.id === ticketId}
                />
              ))}
            </ul>
          )}
        </div>
        {list.data && list.data.total > PAGE_SIZE && (
          <div className={styles.listFoot}>
            <Pagination
              page={filters.page}
              pageSize={PAGE_SIZE}
              total={list.data.total}
              onChange={(page) => setFilters({ page })}
            />
          </div>
        )}
      </section>

      <section className={styles.detailPane} aria-label="Conversation">
        {ticketId ? (
          <TicketView
            key={ticketId}
            ticketId={ticketId}
            backSlot={<BackLink to={`/inbox${qs}`} label="Back to thread list" mobileOnly />}
          />
        ) : (
          <EmptyState
            icon={<Inbox size={20} />}
            title="Select a conversation"
            description="Choose a thread from the list to read and reply."
          />
        )}
      </section>
    </div>
  );
}
