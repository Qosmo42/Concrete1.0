/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { ScrollText } from "lucide-react";
import { Badge, Card, EmptyState, Pagination, Skeleton, Table } from "@openmodmail/ui";
import { listAudit } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock } from "../../components/QueryState";
import styles from "../../components/shared.module.css";

const PAGE_SIZE = 25;

export default function ActivityPage() {
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: qk.audit(page),
    queryFn: () => listAudit({ page, pageSize: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  return (
    <Page wide>
      <PageHeader
        title="Activity logs"
        description="Security-relevant changes made in this workspace."
      />
      {q.isPending ? (
        <Skeleton width="100%" height={240} radius="var(--radius-lg)" />
      ) : q.isError ? (
        <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.items.length === 0 ? (
        <EmptyState
          icon={<ScrollText size={20} />}
          title="No activity yet"
          description="Changes to staff, roles, keys and settings appear here."
        />
      ) : (
        <>
          <Card padded={false}>
            <Table caption="Audit log">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Target</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleString()}</time>
                    </td>
                    <td>
                      <Badge>{e.actorType}</Badge>
                      {e.actorId && <span className={styles.sub}>{e.actorId}</span>}
                    </td>
                    <td>
                      <code className={styles.inlineCode}>{e.action}</code>
                    </td>
                    <td>{e.target ?? "—"}</td>
                    <td>
                      {Object.keys(e.data).length === 0 ? (
                        "—"
                      ) : (
                        <details>
                          <summary>View</summary>
                          <pre className={styles.code}>{JSON.stringify(e.data, null, 2)}</pre>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          <div className={styles.pager}>
            <Pagination page={page} pageSize={PAGE_SIZE} total={q.data.total} onChange={setPage} />
          </div>
        </>
      )}
    </Page>
  );
}
