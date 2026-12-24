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
import { Pencil, Plus, ScrollText, Trash2, Webhook } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Skeleton,
  Switch,
  Table,
  type BadgeTone,
} from "@openmodmail/ui";
import {
  createWebhook,
  deleteWebhook,
  listWebhookDeliveries,
  updateWebhook,
} from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { CreatedWebhook, WebhookInfo } from "../../api/types";
import { useAuth } from "../../auth/context";
import { Callout } from "../../components/Callout";
import { CopyField } from "../../components/CopyField";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock, errorMessage } from "../../components/QueryState";
import { useWebhooks } from "../../features/settings/hooks";
import { webhookUrlProblem } from "../../features/settings/validation";
import { useApiMutation } from "../../lib/useApiMutation";
import styles from "../../components/shared.module.css";

const ALL = "*";

function WebhookModal({
  hook,
  events,
  onClose,
  onCreated,
}: {
  hook: WebhookInfo | null;
  events: readonly string[];
  onClose: () => void;
  onCreated: (h: CreatedWebhook) => void;
}) {
  const [url, setUrl] = useState(hook?.url ?? "");
  const [selected, setSelected] = useState<string[]>(hook?.events ?? []);
  const [touched, setTouched] = useState(false);
  const all = selected.includes(ALL);
  const m = useApiMutation(
    async () => {
      const body = { url: url.trim(), events: selected };
      if (hook) {
        await updateWebhook(hook.id, body);
        return null;
      }
      return createWebhook(body);
    },
    {
      success: hook ? "Webhook saved" : undefined,
      invalidate: [qk.webhooks],
      toastError: false,
      onSuccess: (created) => (created ? onCreated(created) : onClose()),
    },
  );
  const urlErr = webhookUrlProblem(url);
  const evErr = selected.length ? null : "Choose at least one event.";
  const toggle = (e: string, on: boolean) =>
    setSelected((s) => (on ? [...s.filter((x) => x !== ALL), e] : s.filter((x) => x !== e)));
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    setTouched(true);
    if (!urlErr && !evErr) m.mutate();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={hook ? "Edit webhook" : "Add webhook"}
      dismissible={!m.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={m.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="hook-form" loading={m.isPending}>
            {hook ? "Save" : "Add webhook"}
          </Button>
        </>
      }
    >
      <form id="hook-form" className={styles.form} onSubmit={submit} noValidate>
        <Field label="Endpoint URL" required error={touched ? urlErr : null}>
          <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} data-autofocus />
        </Field>
        <fieldset className={styles.group}>
          <legend>Events</legend>
          <div className={styles.checkGrid}>
            <Checkbox
              label="All events"
              checked={all}
              onChange={(e) => setSelected(e.target.checked ? [ALL] : [])}
            />
            {events.map((ev) => (
              <Checkbox
                key={ev}
                label={ev}
                disabled={all}
                checked={all || selected.includes(ev)}
                onChange={(e) => toggle(ev, e.target.checked)}
              />
            ))}
          </div>
        </fieldset>
        {touched && evErr && (
          <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
            {evErr}
          </p>
        )}
        {m.isError && (
          <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
            {errorMessage(m.error)}
          </p>
        )}
      </form>
    </Modal>
  );
}

const STATUS_TONE: Record<string, BadgeTone> = {
  DELIVERED: "success",
  FAILED: "danger",
  PENDING: "warning",
};

function DeliveriesModal({ hook, onClose }: { hook: WebhookInfo; onClose: () => void }) {
  const q = useQuery({
    queryKey: qk.deliveries(hook.id),
    queryFn: () => listWebhookDeliveries(hook.id),
  });
  return (
    <Modal
      open
      onClose={onClose}
      title="Recent deliveries"
      footer={<Button onClick={onClose}>Close</Button>}
    >
      <p className="text-sm" style={{ color: "var(--text-secondary)", wordBreak: "break-all" }}>
        {hook.url}
      </p>
      {q.isPending ? (
        <Skeleton width="100%" height={120} />
      ) : q.isError ? (
        <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.length === 0 ? (
        <EmptyState
          title="No deliveries yet"
          description="Events are delivered here as they happen."
        />
      ) : (
        <Table caption="Webhook deliveries">
          <thead>
            <tr>
              <th>Event</th>
              <th>Status</th>
              <th className={styles.num}>Tries</th>
              <th>Response</th>
            </tr>
          </thead>
          <tbody>
            {q.data.map((d) => (
              <tr key={d.id}>
                <td>
                  <code className={styles.inlineCode}>{d.event}</code>
                  <span className={styles.sub}>{new Date(d.createdAt).toLocaleString()}</span>
                </td>
                <td>
                  <Badge tone={STATUS_TONE[d.status] ?? "neutral"}>{d.status.toLowerCase()}</Badge>
                </td>
                <td className={styles.num}>{d.attempts}</td>
                <td>{d.responseCode ?? d.lastError ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Modal>
  );
}

export default function WebhooksPage() {
  const { can } = useAuth();
  const manage = can("integrations.manage");
  const q = useWebhooks();
  const [editing, setEditing] = useState<WebhookInfo | "new" | null>(null);
  const [created, setCreated] = useState<CreatedWebhook | null>(null);
  const [history, setHistory] = useState<WebhookInfo | null>(null);
  const [target, setTarget] = useState<WebhookInfo | null>(null);
  const toggle = useApiMutation((h: WebhookInfo) => updateWebhook(h.id, { active: !h.active }), {
    invalidate: [qk.webhooks],
  });
  const remove = useApiMutation((id: string) => deleteWebhook(id), {
    success: "Webhook deleted",
    invalidate: [qk.webhooks],
    onSuccess: () => setTarget(null),
    onError: () => setTarget(null),
  });

  return (
    <Page>
      <PageHeader
        title="Webhooks"
        description="Send thread and message events to your own services."
        actions={
          manage && (
            <Button
              variant="primary"
              leftIcon={<Plus size={16} />}
              onClick={() => setEditing("new")}
            >
              Add webhook
            </Button>
          )
        }
      />
      <div className={styles.sections}>
        {q.isPending ? (
          <Skeleton width="100%" height={160} radius="var(--radius-lg)" />
        ) : q.isError ? (
          <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.webhooks.length === 0 ? (
          <EmptyState
            icon={<Webhook size={20} />}
            title="No webhooks"
            description="Add an endpoint to receive signed event callbacks."
          />
        ) : (
          <Card padded={false}>
            <Table caption="Webhooks">
              <thead>
                <tr>
                  <th>Endpoint</th>
                  <th>Events</th>
                  <th>Active</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {q.data.webhooks.map((h) => (
                  <tr key={h.id}>
                    <td style={{ wordBreak: "break-all" }}>{h.url}</td>
                    <td>{h.events.includes(ALL) ? "All events" : `${h.events.length} events`}</td>
                    <td>
                      <Switch
                        label={
                          <span className="sr-only">
                            {h.active ? "Disable" : "Enable"} {h.url}
                          </span>
                        }
                        checked={h.active}
                        disabled={!manage || toggle.isPending}
                        onChange={() => toggle.mutate(h)}
                      />
                    </td>
                    <td>
                      <div className={styles.rowActions}>
                        <IconButton
                          label="View deliveries"
                          icon={<ScrollText size={16} />}
                          onClick={() => setHistory(h)}
                        />
                        <IconButton
                          label="Edit webhook"
                          icon={<Pencil size={16} />}
                          disabled={!manage}
                          onClick={() => setEditing(h)}
                        />
                        <IconButton
                          label="Delete webhook"
                          icon={<Trash2 size={16} />}
                          disabled={!manage}
                          onClick={() => setTarget(h)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        )}
        <Card>
          <h2 className="text-md" style={{ margin: "0 0 var(--space-2)" }}>
            Verifying deliveries
          </h2>
          <p className="text-sm" style={{ margin: 0, color: "var(--text-secondary)" }}>
            Each request carries <code className={styles.inlineCode}>x-openmodmail-signature</code>{" "}
            (<code className={styles.inlineCode}>sha256=&lt;hex&gt;</code>), the HMAC-SHA256 of{" "}
            <code className={styles.inlineCode}>{"{timestamp}.{body}"}</code> using your signing
            secret, and <code className={styles.inlineCode}>x-openmodmail-timestamp</code>. Failed
            deliveries are retried with backoff.
          </p>
        </Card>
      </div>

      {editing !== null && q.data && (
        <WebhookModal
          hook={editing === "new" ? null : editing}
          events={q.data.events}
          onClose={() => setEditing(null)}
          onCreated={(h) => {
            setEditing(null);
            setCreated(h);
          }}
        />
      )}
      {history && <DeliveriesModal hook={history} onClose={() => setHistory(null)} />}
      <Modal
        open={created !== null}
        onClose={() => setCreated(null)}
        title="Copy your signing secret"
        footer={
          <Button variant="primary" onClick={() => setCreated(null)}>
            Done
          </Button>
        }
      >
        <Callout tone="warn">
          This secret is shown once. Use it to verify the signature on each delivery.
        </Callout>
        {created && <CopyField label="Signing secret" value={created.secret} />}
      </Modal>
      <ConfirmDialog
        open={target !== null}
        danger
        title="Delete this webhook?"
        description="It stops receiving events and its delivery history is removed."
        confirmLabel="Delete webhook"
        loading={remove.isPending}
        onConfirm={() => target && remove.mutate(target.id)}
        onCancel={() => setTarget(null)}
      />
    </Page>
  );
}
