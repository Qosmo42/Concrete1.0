/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Avatar, Badge, ConfirmDialog, IconButton, Select, Tooltip } from "@openmodmail/ui";
import { removeStaff, updateStaff } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { Role, StaffMember, Team } from "../../api/types";
import { useAuth } from "../../auth/context";
import { timeAgo } from "../../lib/format";
import { useApiMutation } from "../../lib/useApiMutation";
import { canAssignRole } from "../roles/permissionGroups";
import styles from "../../components/shared.module.css";

export function StaffRow({
  member,
  roles,
  teams,
}: {
  member: StaffMember;
  roles: readonly Role[];
  teams: readonly Team[];
}) {
  const { user, can, permissions } = useAuth();
  const manage = can("staff.manage");
  const isSelf = user?.id === member.userId;
  const [confirm, setConfirm] = useState(false);

  const update = useApiMutation(
    (patch: { roleId?: string; teamId?: string | null }) => updateStaff(member.userId, patch),
    { success: "Staff member updated", invalidate: [qk.staff, qk.teams] },
  );
  const remove = useApiMutation(() => removeStaff(member.userId), {
    success: `${member.user.displayName} removed`,
    invalidate: [qk.staff, qk.teams],
    onSuccess: () => setConfirm(false),
    onError: () => setConfirm(false),
  });

  const name = member.user.displayName;
  return (
    <tr>
      <td>
        <div className={styles.person}>
          <Avatar name={name} src={member.user.avatarUrl} size="sm" />
          <div>
            <span className={styles.personName}>
              {name}
              {isSelf && " (you)"}
            </span>
            <span className={styles.sub}>
              {member.user.email ?? "No email"}
              {member.user.alias && ` · shown to customers as “${member.user.alias}”`}
            </span>
          </div>
        </div>
      </td>
      <td>
        <Select
          size="sm"
          aria-label={`Role for ${name}`}
          value={member.roleId}
          disabled={!manage || update.isPending}
          onChange={(e) => update.mutate({ roleId: e.target.value })}
        >
          {roles.map((r) => (
            <option
              key={r.id}
              value={r.id}
              disabled={r.id !== member.roleId && !canAssignRole(r.permissions, permissions)}
            >
              {r.name}
            </option>
          ))}
        </Select>
      </td>
      <td>
        <Select
          size="sm"
          aria-label={`Team for ${name}`}
          value={member.teamId ?? ""}
          disabled={!manage || update.isPending}
          onChange={(e) => update.mutate({ teamId: e.target.value || null })}
        >
          <option value="">No team</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </td>
      <td className={styles.num}>{member.openTickets}</td>
      <td className="text-muted">
        {member.user.lastSeenAt ? timeAgo(member.user.lastSeenAt) : "Never"}
      </td>
      <td>
        {member.user.discordId ? (
          <Badge tone="success">{member.user.discordUsername ?? "Linked"}</Badge>
        ) : (
          <Badge>Not linked</Badge>
        )}
      </td>
      <td>
        <div className={styles.rowActions}>
          <Tooltip
            content={isSelf ? "You can’t remove yourself" : "Remove from workspace"}
            disabled={!manage && !isSelf}
          >
            <IconButton
              label={`Remove ${name}`}
              icon={<Trash2 size={16} />}
              disabled={!manage || isSelf}
              onClick={() => setConfirm(true)}
            />
          </Tooltip>
        </div>
        <ConfirmDialog
          open={confirm}
          danger
          title={`Remove ${name}?`}
          description="They lose access to this workspace immediately. Their account and past messages are kept."
          confirmLabel="Remove"
          loading={remove.isPending}
          onConfirm={() => remove.mutate()}
          onCancel={() => setConfirm(false)}
        />
      </td>
    </tr>
  );
}
