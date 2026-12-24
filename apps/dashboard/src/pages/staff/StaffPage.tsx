/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { UserCog, UserPlus } from "lucide-react";
import { Button, EmptyState, Skeleton, Table } from "@openmodmail/ui";
import { useAuth } from "../../auth/context";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock } from "../../components/QueryState";
import { AddStaffModal } from "../../features/staff/AddStaffModal";
import { useRolesQuery, useStaffList, useTeamList } from "../../features/staff/hooks";
import { StaffRow } from "../../features/staff/StaffRow";
import styles from "../../components/shared.module.css";

export default function StaffPage() {
  const { can } = useAuth();
  const staff = useStaffList();
  const roles = useRolesQuery();
  const teams = useTeamList();
  const [adding, setAdding] = useState(false);

  const error = staff.error ?? roles.error ?? teams.error;
  const loading = staff.isPending || roles.isPending || teams.isPending;
  const retry = () => {
    void staff.refetch();
    void roles.refetch();
    void teams.refetch();
  };

  return (
    <Page wide>
      <PageHeader
        title="Staff"
        description="People with access to this workspace."
        actions={
          can("staff.manage") && (
            <Button
              variant="primary"
              leftIcon={<UserPlus size={16} />}
              onClick={() => setAdding(true)}
              disabled={!roles.data}
            >
              Add staff
            </Button>
          )
        }
      />
      {loading ? (
        <div className="stack-sm" aria-busy="true" aria-label="Loading staff">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} width="100%" height={52} radius="var(--radius-md)" />
          ))}
        </div>
      ) : error || !staff.data || !roles.data || !teams.data ? (
        <ErrorBlock error={error} onRetry={retry} />
      ) : staff.data.length === 0 ? (
        <EmptyState icon={<UserCog size={20} />} title="No staff yet" />
      ) : (
        <Table caption="Staff members">
          <thead>
            <tr>
              <th>Member</th>
              <th>Role</th>
              <th>Team</th>
              <th className={styles.num}>Open threads</th>
              <th>Last seen</th>
              <th>Discord</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {staff.data.map((m) => (
              <StaffRow key={m.id} member={m} roles={roles.data.roles} teams={teams.data} />
            ))}
          </tbody>
        </Table>
      )}
      {roles.data && (
        <AddStaffModal open={adding} onClose={() => setAdding(false)} roles={roles.data.roles} />
      )}
    </Page>
  );
}
