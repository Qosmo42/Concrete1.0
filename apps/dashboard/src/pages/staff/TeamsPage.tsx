/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type FormEvent } from "react";
import { Plus, Trash2, UsersRound } from "lucide-react";
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Skeleton,
  Table,
  Textarea,
} from "@openmodmail/ui";
import { createTeam, deleteTeam } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { Team } from "../../api/types";
import { useAuth } from "../../auth/context";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock, errorMessage } from "../../components/QueryState";
import { useTeamList } from "../../features/staff/hooks";
import { useApiMutation } from "../../lib/useApiMutation";
import styles from "../../components/shared.module.css";

function CreateTeamModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [touched, setTouched] = useState(false);
  const close = () => {
    setName("");
    setDescription("");
    setTouched(false);
    m.reset();
    onClose();
  };
  const m = useApiMutation(
    () =>
      createTeam({
        name: name.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
      }),
    { success: "Team created", invalidate: [qk.teams], onSuccess: close, toastError: false },
  );
  const nameErr = name.trim() ? null : "Give the team a name.";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!nameErr) m.mutate();
  };
  return (
    <Modal
      open={open}
      onClose={close}
      title="Create team"
      dismissible={!m.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={m.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="create-team-form" loading={m.isPending}>
            Create team
          </Button>
        </>
      }
    >
      <form id="create-team-form" className={styles.form} onSubmit={submit} noValidate>
        <Field label="Name" required error={touched ? nameErr : null}>
          <Input
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            data-autofocus
          />
        </Field>
        <Field label="Description" hint="Optional, up to 200 characters.">
          <Textarea
            rows={3}
            maxLength={200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        {m.isError && (
          <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
            {errorMessage(m.error)}
          </p>
        )}
      </form>
    </Modal>
  );
}

export default function TeamsPage() {
  const { can } = useAuth();
  const teams = useTeamList();
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<Team | null>(null);
  const manage = can("staff.manage");
  const remove = useApiMutation((id: string) => deleteTeam(id), {
    success: "Team deleted",
    invalidate: [qk.teams, qk.staff],
    onSuccess: () => setTarget(null),
    onError: () => setTarget(null),
  });

  return (
    <Page>
      <PageHeader
        title="Teams"
        description="Group staff so threads can be routed to a team."
        actions={
          manage && (
            <Button
              variant="primary"
              leftIcon={<Plus size={16} />}
              onClick={() => setCreating(true)}
            >
              Create team
            </Button>
          )
        }
      />
      {teams.isPending ? (
        <Skeleton width="100%" height={200} radius="var(--radius-lg)" />
      ) : teams.isError ? (
        <ErrorBlock error={teams.error} onRetry={() => void teams.refetch()} />
      ) : teams.data.length === 0 ? (
        <EmptyState
          icon={<UsersRound size={20} />}
          title="No teams yet"
          description="Create a team, then assign staff to it from the Staff page."
          action={
            manage ? (
              <Button variant="primary" onClick={() => setCreating(true)}>
                Create team
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card padded={false}>
          <Table caption="Teams">
            <thead>
              <tr>
                <th>Team</th>
                <th className={styles.num}>Members</th>
                <th className={styles.num}>Threads</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {teams.data.map((t) => (
                <tr key={t.id}>
                  <td>
                    <span className={styles.personName}>{t.name}</span>
                    {t.description && <span className={styles.sub}>{t.description}</span>}
                  </td>
                  <td className={styles.num}>{t._count.memberships}</td>
                  <td className={styles.num}>{t._count.tickets}</td>
                  <td>
                    <div className={styles.rowActions}>
                      <IconButton
                        label={`Delete ${t.name}`}
                        icon={<Trash2 size={16} />}
                        disabled={!manage}
                        onClick={() => setTarget(t)}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      <CreateTeamModal open={creating} onClose={() => setCreating(false)} />
      <ConfirmDialog
        open={target !== null}
        danger
        title={`Delete ${target?.name ?? "team"}?`}
        description="Members stay on staff but lose this team. Threads assigned to it become unassigned from the team."
        confirmLabel="Delete team"
        loading={remove.isPending}
        onConfirm={() => target && remove.mutate(target.id)}
        onCancel={() => setTarget(null)}
      />
    </Page>
  );
}
