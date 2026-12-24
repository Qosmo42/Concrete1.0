/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { forwardRef, type SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cx } from "../../utils";
import styles from "./Field.module.css";

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  size?: "sm" | "md" | "lg";
}

/** Styled native select: keeps full keyboard and mobile support. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, size = "md", children, ...rest },
  ref,
) {
  return (
    <span className={styles.iconWrap}>
      <select
        ref={ref}
        className={cx(styles.control, styles[size], styles.select, className)}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown className={styles.chevron} size={14} aria-hidden="true" />
    </span>
  );
});
