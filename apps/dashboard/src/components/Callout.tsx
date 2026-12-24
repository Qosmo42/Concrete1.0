/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { ReactNode } from "react";
import { cx } from "@openmodmail/ui";
import styles from "./shared.module.css";

/** Inline notice box. `role="status"` for info, `alert` for danger. */
export function Callout({
  tone = "info",
  icon,
  children,
}: {
  tone?: "info" | "warn" | "ok" | "danger";
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cx(
        styles.callout,
        tone === "warn" && styles.calloutWarn,
        tone === "ok" && styles.calloutOk,
        tone === "danger" && styles.calloutDanger,
      )}
    >
      {icon}
      <div>{children}</div>
    </div>
  );
}
