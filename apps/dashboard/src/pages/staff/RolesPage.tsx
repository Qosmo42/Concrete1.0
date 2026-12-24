/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button, Skeleton } from "@openmodmail/ui";
import type { Role } from "../../api/types";
import { useAuth } from "../../auth/context";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock } from "../../components/QueryState";
import { RoleCard } from "../../features/roles/RoleCard";
import { RoleEditorModal } from "../../features/roles/RoleEditorModal";
import { useRolesQuery } from "../../features/staff/hooks";

export default function RolesPage() {
  const { can } = useAuth();
  const q = useRolesQuery();
  const [editing, setEditing] = useState<Role | null>(null);
  const [creating, setCreating] = useState(false);

  return (
    <Page>
      <PageHeader
        title="Roles"
        description="Built-in roles are read-only. Create custom roles for finer control."
        actions={
          can("roles.manage") && (
            <Button
              variant="primary"
              leftIcon={<Plus size={16} />}
              onClick={() => setCreating(true)}
              disabled={!q.data}
            >
              Create role
            </Button>
          )
        }
      />
      {q.isPending ? (
        <div className="stack" aria-busy="true" aria-label="Loading roles">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} width="100%" height={88} radius="var(--radius-lg)" />
          ))}
        </div>
      ) : q.isError ? (
        <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <div className="stack">
            {q.data.roles.map((r) => (
              <RoleCard
                key={r.id}
                role={r}
                allPermissions={q.data.allPermissions}
                onEdit={setEditing}
              />
            ))}
          </div>
          <RoleEditorModal
            open={creating || editing !== null}
            role={editing}
            allPermissions={q.data.allPermissions}
            onClose={() => {
              setCreating(false);
              setEditing(null);
            }}
          />
        </>
      )}
    </Page>
  );
}
