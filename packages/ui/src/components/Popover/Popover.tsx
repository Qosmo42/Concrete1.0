/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cx } from "../../utils";
import styles from "./Popover.module.css";

export interface PopoverTriggerProps {
  onClick: () => void;
  "aria-haspopup": "menu" | "dialog";
  "aria-expanded": boolean;
  "aria-controls": string | undefined;
}

export interface PopoverProps {
  trigger: ReactElement;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: "start" | "end";
  role?: "menu" | "dialog";
  label?: string;
  className?: string;
  /** Called when the panel opens or closes. */
  onOpenChange?: (open: boolean) => void;
}

/** Anchored floating panel with outside-click / Escape dismissal and focus return. */
export function Popover({
  trigger,
  children,
  align = "end",
  role = "dialog",
  label,
  className,
  onOpenChange,
}: PopoverProps) {
  const [open, setOpenState] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  const wrap = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  const setOpen = useCallback(
    (v: boolean) => {
      setOpenState(v);
      onOpenChange?.(v);
    },
    [onOpenChange],
  );
  const close = useCallback(() => {
    setOpen(false);
    wrap.current?.querySelector<HTMLElement>("button,[href]")?.focus();
  }, [setOpen]);

  useLayoutEffect(() => {
    if (!open || !wrap.current) return;
    const r = wrap.current.getBoundingClientRect();
    const top = r.bottom + 6;
    setStyle(
      align === "end"
        ? { top, right: Math.max(8, window.innerWidth - r.right) }
        : { top, left: Math.max(8, r.left) },
    );
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !wrap.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, setOpen]);

  return (
    <>
      <span ref={wrap} className={styles.anchor}>
        {cloneElement(trigger, {
          onClick: () => setOpen(!open),
          "aria-haspopup": role,
          "aria-expanded": open,
          "aria-controls": open ? id : undefined,
        })}
      </span>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role={role}
            aria-label={label}
            className={cx(styles.panel, className)}
            style={style}
          >
            {typeof children === "function" ? children(close) : children}
          </div>,
          document.body,
        )}
    </>
  );
}
