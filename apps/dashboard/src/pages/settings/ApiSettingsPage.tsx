/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type FormEvent } from "react";
import { KeyRound, Plus, Trash2 } from "lucide-react";
import {
  Badge,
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
} from "@openmodmail/ui";
import { createApiKey, revokeApiKey } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { ApiKeyInfo, CreatedApiKey } from "../../api/types";
import { useAuth } from "../../auth/context";
import { Callout } from "../../components/Callout";
import { CopyField } from "../../components/CopyField";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock, errorMessage } from "../../components/QueryState";
import { PermissionMatrix } from "../../features/roles/PermissionMatrix";
import { useRolesQuery } from "../../features/staff/hooks";
import { useApiKeys } from "../../features/settings/hooks";
import { useApiMutation } from "../../lib/useApiMutation";
import styles from "../../components/shared.module.css";

function CreateKeyModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (k: CreatedApiKey) => void;
}) {
  const { permissions } = useAuth();
  const roles = useRolesQuery();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);
  const m = useApiMutation(() => createApiKey({ name: name.trim(), scopes }), {
    invalidate: [qk.apiKeys],
    onSuccess: onCreated,
    toastError: false,
  });
  const nameErr = name.trim() ? null : "Give the key a name.";
  const scopeErr = scopes.length ? null : "Choose at least one permission.";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!nameErr && !scopeErr) m.mutate();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Create API key"
      dismissible={!m.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={m.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="key-form" loading={m.isPending}>
            Create key
          </Button>
        </>
      }
    >
      <form id="key-form" className={styles.form} onSubmit={submit} noValidate>
        <Field
          label="Name"
          required
          error={touched ? nameErr : null}
          hint="For example: Billing sync."
        >
          <Input
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            data-autofocus
          />
        </Field>
        {roles.data && (
          <PermissionMatrix
            legend="Permissions this key may use"
            all={roles.data.allPermissions}
            value={scopes}
            held={permissions}
            onChange={setScopes}
          />
        )}
        {touched && scopeErr && (
          <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
            {scopeErr}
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

export default function ApiSettingsPage() {
  const { can } = useAuth();
  const manage = can("integrations.manage");
  const q = useApiKeys();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [target, setTarget] = useState<ApiKeyInfo | null>(null);
  const revoke = useApiMutation((id: string) => revokeApiKey(id), {
    success: "Key revoked",
    invalidate: [qk.apiKeys],
    onSuccess: () => setTarget(null),
    onError: () => setTarget(null),
  });
  const origin = window.location.origin;

  return (
    <Page>
      <PageHeader
        title="API management"
        description="Keys for external apps to read threads and reply through the REST API."
        actions={
          manage && (
            <Button
              variant="primary"
              leftIcon={<Plus size={16} />}
              onClick={() => setCreating(true)}
            >
              Create key
            </Button>
          )
        }
      />
      <div className={styles.sections}>
        {q.isPending ? (
          <Skeleton width="100%" height={160} radius="var(--radius-lg)" />
        ) : q.isError ? (
          <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.length === 0 ? (
          <EmptyState
            icon={<KeyRound size={20} />}
            title="No API keys"
            description="Create a key to use the REST API from your own tools."
          />
        ) : (
          <Card padded={false}>
            <Table caption="API keys">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Key</th>
                  <th>Permissions</th>
                  <th>Last used</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {q.data.map((k) => (
                  <tr key={k.id}>
                    <td className={styles.personName}>{k.name}</td>
                    <td>
                      <code className={styles.inlineCode}>omk_{k.prefix}_…</code>
                    </td>
                    <td>
                      <Badge>{k.scopes.length} permissions</Badge>
                    </td>
                    <td>{k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : "Never"}</td>
                    <td>
                      <div className={styles.rowActions}>
                        <IconButton
                          label={`Revoke ${k.name}`}
                          icon={<Trash2 size={16} />}
                          disabled={!manage}
                          onClick={() => setTarget(k)}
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
            Using the API
          </h2>
          <p
            className="text-sm"
            style={{ margin: "0 0 var(--space-3)", color: "var(--text-secondary)" }}
          >
            Send the key as a bearer token. Interactive documentation is at{" "}
            <a href="/api/docs">/api/docs</a>.
          </p>
          <pre
            className={styles.code}
          >{`curl ${origin}/api/v1/tickets \\\n  -H "Authorization: Bearer omk_your_key_here"`}</pre>
        </Card>
      </div>

      {creating && (
        <CreateKeyModal
          onClose={() => setCreating(false)}
          onCreated={(k) => {
            setCreating(false);
            setCreated(k);
          }}
        />
      )}
      <Modal
        open={created !== null}
        onClose={() => setCreated(null)}
        title="Copy your new key"
        footer={
          <Button variant="primary" onClick={() => setCreated(null)}>
            Done
          </Button>
        }
      >
        <Callout tone="warn">
          This key is shown once. Store it somewhere safe now: you won’t be able to see it again.
        </Callout>
        {created && <CopyField label="API key" value={created.key} />}
      </Modal>
      <ConfirmDialog
        open={target !== null}
        danger
        title={`Revoke ${target?.name ?? "key"}?`}
        description="Apps using this key stop working immediately. This cannot be undone."
        confirmLabel="Revoke key"
        loading={revoke.isPending}
        onConfirm={() => target && revoke.mutate(target.id)}
        onCancel={() => setTarget(null)}
      />
    </Page>
  );
}
