/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from "react";
import { cx } from "../../utils";
import { Popover } from "./Popover";
import styles from "./Menu.module.css";

export interface MenuProps {
  trigger: ReactElement;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: "start" | "end";
  label?: string;
}

function MenuList({
  children,
  close,
}: {
  children: ReactNode | ((close: () => void) => ReactNode);
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const items = () =>
    Array.from(
      ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [],
    );
  useEffect(() => {
    items()[0]?.focus();
  }, []);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      list[(i + 1) % list.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      list[(i - 1 + list.length) % list.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      list[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      list[list.length - 1]?.focus();
    } else if (e.key === "Tab") close();
  };
  return (
    <div ref={ref} className={styles.list} onKeyDown={onKeyDown}>
      {typeof children === "function" ? children(close) : children}
    </div>
  );
}

/** Dropdown menu. Items call `onSelect`; the menu closes afterwards. */
export function Menu({ trigger, children, align = "end", label }: MenuProps) {
  return (
    <Popover trigger={trigger} align={align} role="menu" label={label}>
      {(close) => (
        <MenuList close={close}>
          {typeof children === "function" ? (
            children(close)
          ) : (
            <CloseOnSelect close={close}>{children}</CloseOnSelect>
          )}
        </MenuList>
      )}
    </Popover>
  );
}

function CloseOnSelect({ close, children }: { close: () => void; children: ReactNode }) {
  // Clicks on menu items bubble here; close after the item's own handler ran.
  return (
    <div
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('[role="menuitem"]')) close();
      }}
    >
      {children}
    </div>
  );
}

export interface MenuItemProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onSelect"> {
  icon?: ReactNode;
  danger?: boolean;
  onSelect?: () => void;
}

export function MenuItem({ icon, danger, onSelect, className, children, ...rest }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      className={cx(styles.item, danger && styles.danger, className)}
      onClick={onSelect}
      {...rest}
    >
      {icon && (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className={styles.text}>{children}</span>
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className={styles.sep} />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className={styles.label}>{children}</div>;
}
