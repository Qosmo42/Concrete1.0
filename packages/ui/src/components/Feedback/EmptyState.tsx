/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { ReactNode } from "react";
import { cx } from "../../utils";
import styles from "./Feedback.module.css";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** Use "danger" for error states. */
  tone?: "neutral" | "danger";
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  tone = "neutral",
}: EmptyStateProps) {
  return (
    <div className={cx(styles.empty, className)} role={tone === "danger" ? "alert" : undefined}>
      {icon && (
        <div className={cx(styles.emptyIcon, tone === "danger" && styles.emptyDanger)}>{icon}</div>
      )}
      <p className={styles.emptyTitle}>{title}</p>
      {description && <p className={styles.emptyDesc}>{description}</p>}
      {action && <div className={styles.emptyAction}>{action}</div>}
    </div>
  );
}
