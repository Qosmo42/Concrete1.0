/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useEffect, useState, type FormEvent } from "react";
import { Button, Field, Input, Modal } from "@openmodmail/ui";
import { createRole, updateRole } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { Role } from "../../api/types";
import { useAuth } from "../../auth/context";
import { errorMessage } from "../../components/QueryState";
import { useApiMutation } from "../../lib/useApiMutation";
import { PermissionMatrix } from "./PermissionMatrix";
import styles from "../../components/shared.module.css";

/** Create (role = null) or edit a custom role. */
export function RoleEditorModal({
  open,
  role,
  allPermissions,
  onClose,
}: {
  open: boolean;
  role: Role | null;
  allPermissions: readonly string[];
  onClose: () => void;
}) {
  const { permissions: held } = useAuth();
  const [name, setName] = useState("");
  const [perms, setPerms] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(role?.name ?? "");
    setPerms(role?.permissions ?? []);
    setTouched(false);
  }, [open, role]);

  const close = () => {
    m.reset();
    onClose();
  };
  const m = useApiMutation(
    () =>
      role
        ? updateRole(role.id, { name: name.trim(), permissions: perms })
        : createRole({ name: name.trim(), permissions: perms }),
    {
      success: role ? "Role updated" : "Role created",
      invalidate: [qk.roles, qk.staff],
      onSuccess: close,
      toastError: false,
    },
  );
  const nameErr = name.trim() ? null : "Give the role a name.";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!nameErr) m.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={role ? `Edit ${role.name}` : "Create role"}
      description="Pick what members with this role can do. You can only grant permissions you hold yourself."
      size="lg"
      dismissible={!m.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={m.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="role-form" loading={m.isPending}>
            {role ? "Save changes" : "Create role"}
          </Button>
        </>
      }
    >
      <form id="role-form" className={styles.form} onSubmit={submit} noValidate>
        <Field label="Name" required error={touched ? nameErr : null}>
          <Input
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            data-autofocus
          />
        </Field>
        <PermissionMatrix all={allPermissions} value={perms} held={held} onChange={setPerms} />
        {m.isError && (
          <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
            {errorMessage(m.error)}
          </p>
        )}
      </form>
    </Modal>
  );
}
