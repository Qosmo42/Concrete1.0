/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { ChevronDown, ChevronRight, Lock, Pencil, Trash2 } from "lucide-react";
import { Badge, Button, Card, ConfirmDialog, Tooltip } from "@openmodmail/ui";
import { deleteRole } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { Role } from "../../api/types";
import { useAuth } from "../../auth/context";
import { useApiMutation } from "../../lib/useApiMutation";
import { PermissionMatrix } from "./PermissionMatrix";
import { lockedPermissions } from "./permissionGroups";

export function RoleCard({
  role,
  allPermissions,
  onEdit,
}: {
  role: Role;
  allPermissions: readonly string[];
  onEdit: (role: Role) => void;
}) {
  const { can, permissions: held } = useAuth();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const builtIn = role.systemKey !== null;
  const manage = can("roles.manage");
  const outranks = lockedPermissions(role.permissions, held).length > 0;
  const members = role._count.memberships;

  const remove = useApiMutation(() => deleteRole(role.id), {
    success: `${role.name} deleted`,
    invalidate: [qk.roles],
    onSuccess: () => setConfirm(false),
    onError: () => setConfirm(false), // the server's reason (e.g. still assigned) shows as a toast
  });

  const actions = builtIn ? (
    <Badge icon={<Lock size={12} />}>Built-in</Badge>
  ) : manage ? (
    <>
      <Tooltip content="This role has permissions you don’t hold" disabled={!outranks}>
        <Button
          size="sm"
          leftIcon={<Pencil size={14} />}
          disabled={outranks}
          onClick={() => onEdit(role)}
        >
          Edit
        </Button>
      </Tooltip>
      <Button
        size="sm"
        variant="danger"
        leftIcon={<Trash2 size={14} />}
        onClick={() => setConfirm(true)}
      >
        Delete
      </Button>
    </>
  ) : null;

  return (
    <Card
      title={role.name}
      description={`${members} ${members === 1 ? "member" : "members"} · ${role.permissions.length} permissions`}
      actions={actions}
    >
      <Button
        size="sm"
        variant="ghost"
        aria-expanded={open}
        leftIcon={open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "Hide permissions" : "Show permissions"}
      </Button>
      {open && (
        <div style={{ marginTop: "var(--space-3)" }}>
          <PermissionMatrix
            all={allPermissions}
            value={role.permissions}
            held={held}
            readOnly
            legend={`${role.name} permissions`}
          />
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        danger
        title={`Delete ${role.name}?`}
        description={
          members > 0
            ? `${members} staff ${members === 1 ? "member has" : "members have"} this role, so the server will refuse. Reassign them first.`
            : "This can’t be undone."
        }
        confirmLabel="Delete role"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirm(false)}
      />
    </Card>
  );
}
