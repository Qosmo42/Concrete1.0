/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Inbox, Ticket } from "lucide-react";
import { Avatar, Button, Card, EmptyState, Skeleton } from "@openmodmail/ui";
import { getOverview } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { Overview } from "../../api/types";
import { useAuth } from "../../auth/context";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock } from "../../components/QueryState";
import { describeEvent } from "../../features/tickets/events";
import { formatDuration, timeAgo } from "../../lib/format";
import styles from "./Overview.module.css";

interface Stat {
  label: string;
  value: string;
  to?: string;
  hint?: string;
}

function stats(o: Overview): Stat[] {
  return [
    { label: "Open", value: String(o.open), to: "/tickets?status=OPEN" },
    {
      label: "Unassigned",
      value: String(o.unassigned),
      to: "/tickets?assignee=unassigned&status=active",
    },
    { label: "Pending", value: String(o.pending), to: "/tickets?status=PENDING" },
    {
      label: "Waiting for user",
      value: String(o.waitingForUser),
      to: "/tickets?status=WAITING_FOR_USER",
    },
    { label: "Resolved", value: String(o.resolved), to: "/tickets?status=RESOLVED" },
    {
      label: "Avg first response",
      value: formatDuration(o.avgFirstResponseMs),
      hint: "Last 30 days",
    },
  ];
}

function StatCard({ stat }: { stat: Stat }) {
  const body = (
    <>
      <span className={styles.statLabel}>{stat.label}</span>
      <span className={styles.statValue}>{stat.value}</span>
      {stat.hint && <span className={styles.statHint}>{stat.hint}</span>}
    </>
  );
  return stat.to ? (
    <Link to={stat.to} className={styles.stat}>
      {body}
    </Link>
  ) : (
    <div className={styles.stat}>{body}</div>
  );
}

function OverviewData() {
  const q = useQuery({ queryKey: qk.overview, queryFn: getOverview });
  if (q.isPending) {
    return (
      <div className="stack" aria-busy="true" aria-label="Loading overview">
        <div className={styles.stats}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} width="100%" height={84} radius="var(--radius-lg)" />
          ))}
        </div>
        <Skeleton width="100%" height={260} radius="var(--radius-lg)" />
      </div>
    );
  }
  if (q.isError)
    return (
      <ErrorBlock
        error={q.error}
        onRetry={() => void q.refetch()}
        title="Couldn’t load the overview"
      />
    );
  const o = q.data;
  const maxMsgs = Math.max(1, ...o.staffActivity.map((s) => s.messages));
  return (
    <div className="stack">
      <div className={styles.stats}>
        {stats(o).map((s) => (
          <StatCard key={s.label} stat={s} />
        ))}
      </div>
      <div className={styles.columns}>
        <Card title="Recent activity" description="Latest thread events" padded={false}>
          {o.recentActivity.length === 0 ? (
            <EmptyState title="Nothing yet" description="Thread events will show up here." />
          ) : (
            <ul role="list" className={styles.feed}>
              {o.recentActivity.map((e) => (
                <li key={e.id}>
                  <Link to={`/inbox/${e.ticketId}`} className={styles.feedItem}>
                    <span className={styles.feedMain}>
                      <span className="text-muted">#{e.ticket.number}</span>{" "}
                      <span className="truncate">{e.ticket.subject}</span>
                    </span>
                    <span className={styles.feedSub}>
                      {describeEvent(e)} · {timeAgo(e.createdAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Staff activity" description="Replies in the last 7 days" padded={false}>
          {o.staffActivity.length === 0 ? (
            <EmptyState title="No replies this week" />
          ) : (
            <ul role="list" className={styles.feed}>
              {[...o.staffActivity]
                .sort((a, b) => b.messages - a.messages)
                .map((s) => (
                  <li key={s.userId ?? s.name} className={styles.staffRow}>
                    <Avatar name={s.name} size="sm" />
                    <span className={styles.staffName}>{s.name}</span>
                    <span className={styles.bar} aria-hidden="true">
                      <span style={{ width: `${(s.messages / maxMsgs) * 100}%` }} />
                    </span>
                    <span className={styles.staffCount}>{s.messages}</span>
                  </li>
                ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const { can, user, workspace } = useAuth();
  return (
    <Page>
      <PageHeader
        title={`Welcome back, ${user?.displayName ?? ""}`.trim()}
        description={workspace ? `Here’s what’s happening in ${workspace.name}.` : undefined}
        actions={
          can("tickets.read") ? (
            <Link to="/inbox">
              <Button variant="primary" leftIcon={<Inbox size={14} />}>
                Open inbox
              </Button>
            </Link>
          ) : undefined
        }
      />
      {can("analytics.read") ? (
        <OverviewData />
      ) : (
        <EmptyState
          icon={<Ticket size={20} />}
          title="Statistics aren’t available for your role"
          description={
            can("tickets.read")
              ? "You can still work on threads from the inbox."
              : "Ask an administrator for access."
          }
        />
      )}
    </Page>
  );
}
