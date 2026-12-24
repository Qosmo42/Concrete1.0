/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type FormEvent } from "react";
import { Button, Field, Input, Modal, Select } from "@openmodmail/ui";
import { addStaff } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { Role } from "../../api/types";
import { useAuth } from "../../auth/context";
import { Callout } from "../../components/Callout";
import { errorMessage } from "../../components/QueryState";
import { useApiMutation } from "../../lib/useApiMutation";
import { canAssignRole } from "../roles/permissionGroups";
import styles from "../../components/shared.module.css";

export const MIN_PASSWORD = 10;

export function AddStaffModal({
  open,
  onClose,
  roles,
}: {
  open: boolean;
  onClose: () => void;
  roles: readonly Role[];
}) {
  const { permissions } = useAuth();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState("");
  const [showErrors, setShowErrors] = useState(false);

  const reset = () => {
    setEmail("");
    setDisplayName("");
    setPassword("");
    setRoleId("");
    setShowErrors(false);
  };
  const close = () => {
    reset();
    m.reset();
    onClose();
  };
  const m = useApiMutation(
    () =>
      addStaff({
        email: email.trim(),
        roleId,
        ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
        ...(password ? { password } : {}),
      }),
    {
      success: "Staff member added",
      invalidate: [qk.staff, qk.teams],
      onSuccess: close,
      toastError: false,
    },
  );

  const emailErr = /^\S+@\S+\.\S+$/.test(email.trim()) ? null : "Enter a valid email address.";
  const roleErr = roleId ? null : "Choose a role.";
  // Password and name are optional (existing accounts), but if either is given they must be valid.
  const passErr =
    password && password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : null;
  const nameErr =
    password && !displayName.trim() ? "A name is required when you set a password." : null;
  const invalid = Boolean(emailErr || roleErr || passErr || nameErr);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setShowErrors(true);
    if (!invalid) m.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Add staff"
      size="md"
      dismissible={!m.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={m.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="add-staff-form" loading={m.isPending}>
            Add staff
          </Button>
        </>
      }
    >
      <form id="add-staff-form" className={styles.form} onSubmit={submit} noValidate>
        <Callout>
          If the email already has an OpenModmail account, they simply get access to this workspace
          with the role you pick. For a <strong>new</strong> person, also set a name and a password
          of at least {MIN_PASSWORD} characters and share it with them securely.
        </Callout>
        <Field label="Email" required error={showErrors ? emailErr : null}>
          <Input
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            data-autofocus
          />
        </Field>
        <Field label="Role" required error={showErrors ? roleErr : null}>
          <Select value={roleId} onChange={(e) => setRoleId(e.target.value)}>
            <option value="">Select a role…</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id} disabled={!canAssignRole(r.permissions, permissions)}>
                {r.name}
                {canAssignRole(r.permissions, permissions) ? "" : " (more powerful than yours)"}
              </option>
            ))}
          </Select>
        </Field>
        <div className={styles.formRow}>
          <Field
            label="Display name"
            hint="Only for new accounts."
            error={showErrors ? nameErr : null}
          >
            <Input
              value={displayName}
              maxLength={60}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </Field>
          <Field label="Password" hint="Only for new accounts." error={showErrors ? passErr : null}>
            <Input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
        </div>
        {m.isError && (
          <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
            {errorMessage(m.error)}
          </p>
        )}
      </form>
    </Modal>
  );
}
