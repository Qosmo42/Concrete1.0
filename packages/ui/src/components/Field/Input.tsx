/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "../../utils";
import styles from "./Field.module.css";

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  leftIcon?: ReactNode;
  size?: "sm" | "md" | "lg";
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { leftIcon, size = "md", className, ...rest },
  ref,
) {
  if (!leftIcon)
    return <input ref={ref} className={cx(styles.control, styles[size], className)} {...rest} />;
  return (
    <span className={styles.iconWrap}>
      <span className={styles.leftIcon} aria-hidden="true">
        {leftIcon}
      </span>
      <input
        ref={ref}
        className={cx(styles.control, styles[size], styles.withIcon, className)}
        {...rest}
      />
    </span>
  );
});
