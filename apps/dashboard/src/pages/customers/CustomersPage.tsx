/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useEffect, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Search, Users } from "lucide-react";
import {
  Avatar,
  Badge,
  ClickableRow,
  EmptyState,
  Input,
  Pagination,
  Skeleton,
  Table,
} from "@openmodmail/ui";
import { listCustomers } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock } from "../../components/QueryState";
import { timeAgo } from "../../lib/format";
import styles from "../../components/shared.module.css";

const PAGE_SIZE = 25;

export default function CustomersPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const q = params.get("q") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [text, setText] = useState(q);

  // Debounce typing into the URL so the list refetches once the user pauses.
  useEffect(() => {
    if (text.trim() === q) return;
    const t = window.setTimeout(() => {
      const next = new URLSearchParams(params);
      if (text.trim()) next.set("q", text.trim());
      else next.delete("q");
      next.delete("page");
      setParams(next, { replace: true });
    }, 300);
    return () => window.clearTimeout(t);
  }, [text, q, params, setParams]);

  const list = useQuery({
    queryKey: qk.customerList(q, page),
    queryFn: () => listCustomers({ q, page, pageSize: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const setPage = (p: number) => {
    const next = new URLSearchParams(params);
    if (p > 1) next.set("page", String(p));
    else next.delete("page");
    setParams(next);
  };

  return (
    <Page>
      <PageHeader title="Customers" description="People who have contacted you through Discord." />
      <div className={styles.toolbar}>
        <div className={styles.grow}>
          <Input
            leftIcon={<Search size={14} />}
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search by username or Discord ID"
            aria-label="Search customers"
          />
        </div>
      </div>
      {list.isPending ? (
        <div className="stack-sm" aria-busy="true" aria-label="Loading customers">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} width="100%" height={48} radius="var(--radius-md)" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorBlock error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.items.length === 0 ? (
        <EmptyState
          icon={<Users size={20} />}
          title={q ? "No customers match your search" : "No customers yet"}
          description={
            q ? "Try a different username or Discord ID." : "Customers appear when they DM the bot."
          }
        />
      ) : (
        <>
          <Table caption="Customers">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Discord ID</th>
                <th className={styles.num}>Threads</th>
                <th>Since</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((c) => (
                <ClickableRow key={c.id} onClick={() => navigate(`/customers/${c.id}`)}>
                  <td>
                    <div className={styles.person}>
                      <Avatar name={c.username} src={c.avatarUrl} size="sm" />
                      <Link to={`/customers/${c.id}`} className={styles.personName}>
                        {c.username}
                      </Link>
                      {c.blocked && <Badge tone="danger">Blocked</Badge>}
                    </div>
                  </td>
                  <td>
                    <span className={styles.inlineCode}>{c.discordId}</span>
                  </td>
                  <td className={styles.num}>{c._count.tickets}</td>
                  <td className="text-muted">{timeAgo(c.createdAt)}</td>
                </ClickableRow>
              ))}
            </tbody>
          </Table>
          <div className={styles.pager}>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={list.data.total}
              onChange={setPage}
            />
          </div>
        </>
      )}
    </Page>
  );
}
