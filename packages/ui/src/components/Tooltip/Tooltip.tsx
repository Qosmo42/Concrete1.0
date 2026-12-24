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
  useRef,
  useState,
  type ReactElement,
} from "react";
import { createPortal } from "react-dom";
import styles from "./Tooltip.module.css";

export interface TooltipProps {
  content: string;
  placement?: "top" | "right" | "bottom";
  disabled?: boolean;
  children: ReactElement<{ "aria-describedby"?: string }>;
}

interface Pos {
  top: number;
  left: number;
}

/** Shows on hover and keyboard focus; dismissed with Escape. Rendered in a portal so it is never clipped. */
export function Tooltip({ content, placement = "top", disabled, children }: TooltipProps) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<Pos | null>(null);

  const show = useCallback(() => {
    const r = anchor.current?.getBoundingClientRect();
    if (!r) return;
    if (placement === "right") setPos({ top: r.top + r.height / 2, left: r.right + 8 });
    else if (placement === "bottom") setPos({ top: r.bottom + 8, left: r.left + r.width / 2 });
    else setPos({ top: r.top - 8, left: r.left + r.width / 2 });
  }, [placement]);
  const hide = useCallback(() => setPos(null), []);

  useEffect(() => {
    if (!pos) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", hide, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", hide, true);
    };
  }, [pos, hide]);

  if (disabled || !content) return children;
  return (
    <>
      <span
        ref={anchor}
        className={styles.anchor}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        {cloneElement(children, { "aria-describedby": pos ? id : undefined })}
      </span>
      {pos &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            className={`${styles.tip} ${styles[placement]}`}
            style={{ top: pos.top, left: pos.left }}
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
}
