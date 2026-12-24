/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "../../utils";
import styles from "./Toggle.module.css";

interface ToggleProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  label: ReactNode;
  description?: ReactNode;
}

export const Checkbox = forwardRef<HTMLInputElement, ToggleProps>(function Checkbox(
  { label, description, className, id, ...rest },
  ref,
) {
  const uid = useId();
  const inputId = id ?? uid;
  return (
    <div className={cx(styles.wrap, className)}>
      <input ref={ref} id={inputId} type="checkbox" className={styles.checkbox} {...rest} />
      <label htmlFor={inputId} className={styles.text}>
        <span>{label}</span>
        {description && <span className={styles.desc}>{description}</span>}
      </label>
    </div>
  );
});

/** A boolean switch (role="switch"). */
export const Switch = forwardRef<HTMLInputElement, ToggleProps>(function Switch(
  { label, description, className, id, ...rest },
  ref,
) {
  const uid = useId();
  const inputId = id ?? uid;
  return (
    <div className={cx(styles.wrap, className)}>
      <input
        ref={ref}
        id={inputId}
        type="checkbox"
        role="switch"
        className={styles.switch}
        {...rest}
      />
      <label htmlFor={inputId} className={styles.text}>
        <span>{label}</span>
        {description && <span className={styles.desc}>{description}</span>}
      </label>
    </div>
  );
});
