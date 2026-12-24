/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Checkbox, Tooltip } from "@openmodmail/ui";
import {
  groupPermissions,
  isSelectable,
  permissionLabel,
  togglePermission,
} from "./permissionGroups";
import styles from "../../components/shared.module.css";

/**
 * Grouped permission checkboxes. Permissions you don't hold are disabled with an explanation;
 * `readOnly` disables everything (built-in roles).
 */
export function PermissionMatrix({
  all,
  value,
  held,
  onChange,
  readOnly = false,
  legend = "Permissions",
}: {
  all: readonly string[];
  value: readonly string[];
  held: readonly string[];
  onChange?: (next: string[]) => void;
  readOnly?: boolean;
  legend?: string;
}) {
  return (
    <div className="stack-sm" role="group" aria-label={legend}>
      {groupPermissions(all).map(({ group, permissions }) => (
        <fieldset key={group} className={styles.group}>
          <legend>{group}</legend>
          <div className={styles.checkGrid}>
            {permissions.map((p) => {
              const selectable = isSelectable(p, held);
              const box = (
                <Checkbox
                  label={permissionLabel(p)}
                  description={p}
                  checked={value.includes(p)}
                  disabled={readOnly || !selectable}
                  onChange={(e) => onChange?.(togglePermission(value, p, e.target.checked, all))}
                />
              );
              return readOnly || selectable ? (
                <div key={p}>{box}</div>
              ) : (
                <Tooltip key={p} content="You don’t hold this permission, so you can’t grant it.">
                  <div>{box}</div>
                </Tooltip>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
