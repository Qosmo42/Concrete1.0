/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { HTMLAttributes, TableHTMLAttributes } from "react";
import { cx } from "../../utils";
import styles from "./Table.module.css";

/** Simple styled table inside a horizontally scrollable region. Use native thead/tbody/tr/th/td inside. */
export function Table({
  className,
  children,
  caption,
  ...rest
}: TableHTMLAttributes<HTMLTableElement> & { caption?: string }) {
  return (
    <div className={styles.wrap} role="region" aria-label={caption} tabIndex={0}>
      <table className={cx(styles.table, className)} {...rest}>
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

/** Row that is visually interactive (hover) — pair with a link/button in one cell for keyboard access. */
export function ClickableRow({ className, ...rest }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cx(styles.clickable, className)} {...rest} />;
}
