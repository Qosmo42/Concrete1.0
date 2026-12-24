/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  Avatar,
  Badge,
  Card,
  ClickableRow,
  EmptyState,
  Skeleton,
  StatusBadge,
  PriorityBadge,
  Table,
} from "@openmodmail/ui";
import { Ticket } from "lucide-react";
import { getCustomer } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import { useAuth } from "../../auth/context";
import { BackLink } from "../../components/BackLink";
import { CopyField } from "../../components/CopyField";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock } from "../../components/QueryState";
import { BlockToggle } from "../../features/customers/BlockToggle";
import { CustomerNotes } from "../../features/customers/CustomerNotes";
import { formatDateTime } from "../../lib/format";
import styles from "../../components/shared.module.css";

export default function CustomerDetailPage() {
  const { id = "" } = useParams();
  const { can } = useAuth();
  const q = useQuery({ queryKey: qk.customer(id), queryFn: () => getCustomer(id), enabled: !!id });

  if (q.isPending)
    return (
      <Page>
        <Skeleton width="100%" height={320} radius="var(--radius-lg)" />
      </Page>
    );
  if (q.isError)
    return (
      <Page>
        <BackLink to="/customers" label="Customers" />
        <ErrorBlock
          error={q.error}
          onRetry={() => void q.refetch()}
          title="Couldn’t load this customer"
        />
      </Page>
    );
  const c = q.data;
  return (
    <Page>
      <BackLink to="/customers" label="Customers" />
      <PageHeader
        title={c.username}
        description={`Customer since ${formatDateTime(c.createdAt)}`}
        actions={<BlockToggle customerId={c.id} username={c.username} blocked={c.blocked} />}
      />
      <div className={styles.sections} style={{ maxWidth: "none" }}>
        <Card title="Profile">
          <div className={styles.person} style={{ marginBottom: "var(--space-4)" }}>
            <Avatar name={c.username} src={c.avatarUrl} size="lg" />
            <div>
              <span className={styles.personName}>{c.username}</span>
              {c.blocked ? (
                <Badge tone="danger">Blocked</Badge>
              ) : (
                <Badge tone="success">Active</Badge>
              )}
            </div>
          </div>
          <p className="text-sm text-secondary" style={{ marginBottom: "var(--space-2)" }}>
            Discord ID
          </p>
          <CopyField value={c.discordId} label="Discord ID" />
        </Card>
        <Card title="Private notes" description="Visible to staff only.">
          <CustomerNotes customerId={c.id} notes={c.notes} canEdit={can("tickets.note")} />
        </Card>
        <Card title="Thread history" padded={false}>
          {c.tickets.length === 0 ? (
            <EmptyState icon={<Ticket size={20} />} title="No threads yet" />
          ) : (
            <Table caption="Thread history">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Subject</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Opened</th>
                </tr>
              </thead>
              <tbody>
                {c.tickets.map((t) => (
                  <ClickableRow key={t.id}>
                    <td>#{t.number}</td>
                    <td>
                      <Link to={`/tickets/${t.id}`} className={styles.personName}>
                        {t.subject || "(no subject)"}
                      </Link>
                    </td>
                    <td>
                      <StatusBadge status={t.status} />
                    </td>
                    <td>
                      <PriorityBadge priority={t.priority} />
                    </td>
                    <td className="text-muted">{formatDateTime(t.createdAt)}</td>
                  </ClickableRow>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </Page>
  );
}
