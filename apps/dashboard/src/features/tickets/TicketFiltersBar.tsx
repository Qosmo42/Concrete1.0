/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Input, Select } from "@openmodmail/ui";
import { PRIORITY_META, STATUS_META } from "@openmodmail/ui";
import { TICKET_PRIORITIES, TICKET_STATUSES } from "@openmodmail/shared";
import { useAuth } from "../../auth/context";
import { useStaffOptions } from "./hooks";
import type { FilterState } from "./filters";
import styles from "./Lists.module.css";

interface Props {
  value: FilterState;
  onChange: (next: Partial<FilterState>) => void;
  /** Stack controls vertically (narrow list pane). */
  compact?: boolean;
}

export function TicketFiltersBar({ value, onChange, compact }: Props) {
  const { can } = useAuth();
  const staff = useStaffOptions(can("staff.read"));
  const [q, setQ] = useState(value.q);

  // Keep the box in sync with the URL (e.g. global search), and debounce typing into the URL.
  useEffect(() => setQ(value.q), [value.q]);
  useEffect(() => {
    if (q === value.q) return;
    const t = window.setTimeout(() => onChange({ q, page: 1 }), 300);
    return () => window.clearTimeout(t);
  }, [q, value.q, onChange]);

  return (
    <div
      className={compact ? styles.filtersCompact : styles.filters}
      role="search"
      aria-label="Filter threads"
    >
      <div className={styles.searchBox}>
        <Input
          type="search"
          size="sm"
          leftIcon={<Search size={14} />}
          placeholder="Search subject, customer, #number"
          aria-label="Search threads"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <Select
        size="sm"
        aria-label="Status"
        value={value.status}
        onChange={(e) => onChange({ status: e.target.value as FilterState["status"], page: 1 })}
      >
        <option value="">All statuses</option>
        <option value="active">Active</option>
        {TICKET_STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_META[s].label}
          </option>
        ))}
      </Select>
      <Select
        size="sm"
        aria-label="Priority"
        value={value.priority}
        onChange={(e) => onChange({ priority: e.target.value as FilterState["priority"], page: 1 })}
      >
        <option value="">Any priority</option>
        {TICKET_PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {PRIORITY_META[p].label}
          </option>
        ))}
      </Select>
      <Select
        size="sm"
        aria-label="Assignee"
        value={value.assignee}
        onChange={(e) => onChange({ assignee: e.target.value, page: 1 })}
      >
        <option value="">Anyone</option>
        <option value="me">Assigned to me</option>
        <option value="unassigned">Unassigned</option>
        {staff.data?.map((s) => (
          <option key={s.userId} value={s.userId}>
            {s.user.displayName}
          </option>
        ))}
      </Select>
    </div>
  );
}
