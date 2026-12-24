/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Link, useNavigate } from "react-router-dom";
import { Ticket } from "lucide-react";
import {
  Avatar,
  ClickableRow,
  EmptyState,
  Pagination,
  PriorityBadge,
  Skeleton,
  StatusBadge,
  Table,
} from "@openmodmail/ui";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock } from "../../components/QueryState";
import { toApiFilters } from "../../features/tickets/filters";
import { useTicketList } from "../../features/tickets/hooks";
import { TicketFiltersBar } from "../../features/tickets/TicketFiltersBar";
import { useFilterParams } from "../../features/tickets/useFilterParams";
import { timeAgo } from "../../lib/format";
import styles from "../../features/tickets/Lists.module.css";

const PAGE_SIZE = 25;

export default function TicketsPage() {
  const { filters, setFilters } = useFilterParams();
  const navigate = useNavigate();
  const list = useTicketList(toApiFilters(filters, PAGE_SIZE));

  return (
    <Page wide>
      <PageHeader title="Threads" description="All conversations, most recent activity first." />
      <div className="stack">
        <TicketFiltersBar value={filters} onChange={setFilters} />
        {list.isPending ? (
          <div className="stack-sm" aria-busy="true" aria-label="Loading threads">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} width="100%" height={40} radius="var(--radius-md)" />
            ))}
          </div>
        ) : list.isError ? (
          <ErrorBlock
            error={list.error}
            onRetry={() => void list.refetch()}
            title="Couldn’t load threads"
          />
        ) : list.data.items.length === 0 ? (
          <EmptyState
            icon={<Ticket size={20} />}
            title="No threads found"
            description="No threads match these filters."
          />
        ) : (
          <Table caption="Tickets">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Subject</th>
                <th scope="col">Customer</th>
                <th scope="col">Status</th>
                <th scope="col">Priority</th>
                <th scope="col">Assignee</th>
                <th scope="col">Updated</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((t) => (
                <ClickableRow
                  key={t.id}
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest("a")) navigate(`/tickets/${t.id}`);
                  }}
                >
                  <td className="text-muted">{t.number}</td>
                  <td className={styles.tableCell}>
                    <Link
                      to={`/tickets/${t.id}`}
                      className={`${styles.subjectLink} truncate`}
                      style={{ display: "block" }}
                    >
                      {t.subject}
                    </Link>
                    {t.unread && (
                      <span className="text-xs" style={{ color: "var(--accent)" }}>
                        Unread
                      </span>
                    )}
                  </td>
                  <td>
                    <span className={styles.cellUser}>
                      <Avatar name={t.customer.username} src={t.customer.avatarUrl} size="xs" />
                      <span className="truncate">{t.customer.username}</span>
                    </span>
                  </td>
                  <td>
                    <StatusBadge status={t.status} />
                  </td>
                  <td>
                    <PriorityBadge priority={t.priority} />
                  </td>
                  <td>
                    {t.assignee ? (
                      <span className={styles.cellUser}>
                        <Avatar
                          name={t.assignee.displayName}
                          src={t.assignee.avatarUrl}
                          size="xs"
                        />
                        <span className="truncate">{t.assignee.displayName}</span>
                      </span>
                    ) : (
                      <span className="text-muted">Unassigned</span>
                    )}
                  </td>
                  <td className="text-muted" style={{ whiteSpace: "nowrap" }}>
                    {timeAgo(t.lastMessageAt)}
                  </td>
                </ClickableRow>
              ))}
            </tbody>
          </Table>
        )}
        {list.data && (
          <div className={styles.pager}>
            <Pagination
              page={filters.page}
              pageSize={PAGE_SIZE}
              total={list.data.total}
              onChange={(page) => setFilters({ page })}
            />
          </div>
        )}
      </div>
    </Page>
  );
}
