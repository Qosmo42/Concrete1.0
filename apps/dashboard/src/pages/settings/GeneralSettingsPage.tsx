/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type FormEvent } from "react";
import { Button, Card, Field, Input, Skeleton, Textarea } from "@openmodmail/ui";
import { updateSettings } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { WorkspaceSettings } from "../../api/types";
import { useAuth } from "../../auth/context";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock } from "../../components/QueryState";
import { useApiMutation } from "../../lib/useApiMutation";
import { CategoriesCard } from "../../features/settings/CategoriesCard";
import { useSettings } from "../../features/settings/hooks";
import styles from "../../components/shared.module.css";

const toDays = (v: string): number => Math.max(0, Math.min(3650, Math.floor(Number(v) || 0)));

function GeneralForm({ data }: { data: WorkspaceSettings }) {
  const { can } = useAuth();
  const manage = can("settings.manage");
  const [name, setName] = useState(data.name);
  const [autoClose, setAutoClose] = useState(String(data.settings.autoCloseDays ?? 0));
  const [retention, setRetention] = useState(String(data.settings.retentionDays ?? 0));
  const [welcome, setWelcome] = useState(data.settings.welcomeMessage ?? "");
  const [closing, setClosing] = useState(data.settings.closeMessage ?? "");
  const save = useApiMutation(
    () =>
      updateSettings({
        name: name.trim(),
        settings: {
          autoCloseDays: Math.min(365, toDays(autoClose)),
          retentionDays: toDays(retention),
          welcomeMessage: welcome.trim(),
          closeMessage: closing.trim(),
        },
      }),
    { success: "Settings saved", invalidate: [qk.settings, qk.me] },
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) save.mutate();
  };
  return (
    <Card>
      <form className={styles.form} onSubmit={submit} noValidate>
        <Field label="Workspace name" required error={name.trim() ? null : "Enter a name."}>
          <Input
            value={name}
            maxLength={60}
            disabled={!manage}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <div className={styles.formRow}>
          <Field
            label="Auto-close after (days)"
            hint="Close threads waiting on the customer this long. 0 turns it off."
          >
            <Input
              type="number"
              min={0}
              max={365}
              value={autoClose}
              disabled={!manage}
              onChange={(e) => setAutoClose(e.target.value)}
            />
          </Field>
          <Field
            label="Keep closed threads (days)"
            hint="Delete closed threads after this long. 0 keeps them forever."
          >
            <Input
              type="number"
              min={0}
              max={3650}
              value={retention}
              disabled={!manage}
              onChange={(e) => setRetention(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Welcome message" hint="Optional text for new threads.">
          <Textarea
            rows={3}
            maxLength={1000}
            value={welcome}
            disabled={!manage}
            onChange={(e) => setWelcome(e.target.value)}
          />
        </Field>
        <Field
          label="Close message"
          hint="Sent to the customer when a thread is closed automatically."
        >
          <Textarea
            rows={3}
            maxLength={1000}
            value={closing}
            disabled={!manage}
            onChange={(e) => setClosing(e.target.value)}
          />
        </Field>
        {manage && (
          <div className={styles.formActions}>
            <Button
              type="submit"
              variant="primary"
              loading={save.isPending}
              disabled={!name.trim()}
            >
              Save settings
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

export default function GeneralSettingsPage() {
  const q = useSettings();
  return (
    <Page>
      <PageHeader
        title="General settings"
        description="Workspace behaviour, categories and thread forms."
      />
      <div className={styles.sections}>
        {q.isPending ? (
          <Skeleton width="100%" height={320} radius="var(--radius-lg)" />
        ) : q.isError ? (
          <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <GeneralForm data={q.data} />
        )}
        <CategoriesCard />
      </div>
    </Page>
  );
}
