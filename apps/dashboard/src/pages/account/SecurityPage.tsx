/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge, Button, Card, ConfirmDialog, Field, Input, Skeleton, Table } from "@openmodmail/ui";
import { changePassword, listSessions, revokeSession } from "../../api/auth";
import { qk } from "../../api/queryKeys";
import type { SessionInfo } from "../../api/types";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock, errorMessage } from "../../components/QueryState";
import { useApiMutation } from "../../lib/useApiMutation";
import { passwordProblem } from "../../features/settings/validation";
import styles from "../../components/shared.module.css";

function PasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState(false);
  const m = useApiMutation(() => changePassword(current, next), {
    success: "Password changed. Other sessions were signed out.",
    invalidate: [qk.sessions],
    toastError: false,
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setConfirm("");
      setTouched(false);
    },
  });
  const problem = passwordProblem(next, confirm);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!problem && current) m.mutate();
  };
  return (
    <Card>
      <h2 className="text-md" style={{ margin: "0 0 var(--space-3)" }}>
        Change password
      </h2>
      <form className={styles.form} onSubmit={submit} noValidate>
        <Field
          label="Current password"
          required
          error={touched && !current ? "Enter your current password." : null}
        >
          <Input
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </Field>
        <Field label="New password" required hint="At least 10 characters.">
          <Input
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </Field>
        <Field label="Confirm new password" required error={touched ? problem : null}>
          <Input
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
        {m.isError && (
          <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
            {errorMessage(m.error)}
          </p>
        )}
        <div className={styles.formActions}>
          <Button type="submit" variant="primary" loading={m.isPending}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  );
}

function SessionsCard() {
  const q = useQuery({ queryKey: qk.sessions, queryFn: listSessions });
  const [target, setTarget] = useState<SessionInfo | null>(null);
  const revoke = useApiMutation((id: string) => revokeSession(id), {
    success: "Session signed out",
    invalidate: [qk.sessions],
    onSuccess: () => setTarget(null),
    onError: () => setTarget(null),
  });
  return (
    <Card padded={false}>
      <h2 className="text-md" style={{ margin: 0, padding: "var(--space-4) var(--space-4) 0" }}>
        Active sessions
      </h2>
      {q.isPending ? (
        <Skeleton width="100%" height={120} />
      ) : q.isError ? (
        <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <Table caption="Active sessions">
          <thead>
            <tr>
              <th>Device</th>
              <th>IP</th>
              <th>Last active</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {q.data.map((s) => (
              <tr key={s.id}>
                <td>
                  <span
                    className={styles.sub}
                    style={{ maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis" }}
                  >
                    {s.userAgent ?? "Unknown device"}
                  </span>
                  {s.current && <Badge tone="success">This session</Badge>}
                </td>
                <td>{s.ip ?? "—"}</td>
                <td>{new Date(s.lastUsedAt).toLocaleString()}</td>
                <td>
                  <div className={styles.rowActions}>
                    {!s.current && (
                      <Button size="sm" variant="ghost" onClick={() => setTarget(s)}>
                        Sign out
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <ConfirmDialog
        open={target !== null}
        danger
        title="Sign out this session?"
        description="That device will need to sign in again."
        confirmLabel="Sign out"
        loading={revoke.isPending}
        onConfirm={() => target && revoke.mutate(target.id)}
        onCancel={() => setTarget(null)}
      />
    </Card>
  );
}

export default function SecurityPage() {
  return (
    <Page>
      <PageHeader title="Security" description="Password and signed-in devices." />
      <div className={styles.sections}>
        <PasswordCard />
        <SessionsCard />
      </div>
    </Page>
  );
}
