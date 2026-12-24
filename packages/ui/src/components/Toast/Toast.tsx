/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { IconButton } from "../Button/IconButton";
import styles from "./Toast.module.css";

export type ToastVariant = "success" | "error" | "info";
interface ToastItem {
  id: number;
  message: string;
  title?: string;
  variant: ToastVariant;
}
export interface ToastOptions {
  title?: string;
  variant?: ToastVariant;
  durationMs?: number;
}

interface ToastApi {
  toast: (message: string, options?: ToastOptions) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const ICONS = { success: CheckCircle2, error: AlertCircle, info: Info } as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    (message: string, options: ToastOptions = {}) => {
      const id = ++seq.current;
      setItems((l) => [
        ...l.slice(-3),
        { id, message, title: options.title, variant: options.variant ?? "info" },
      ]);
      window.setTimeout(() => dismiss(id), options.durationMs ?? 5000);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      toast,
      success: (m, title) => toast(m, { variant: "success", title }),
      error: (m, title) => toast(m, { variant: "error", title, durationMs: 8000 }),
      info: (m, title) => toast(m, { variant: "info", title }),
    }),
    [toast],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className={styles.region} role="region" aria-label="Notifications" aria-live="polite">
          {items.map((t) => {
            const Icon = ICONS[t.variant];
            return (
              <div
                key={t.id}
                className={`${styles.toast} ${styles[t.variant]}`}
                role={t.variant === "error" ? "alert" : "status"}
              >
                <Icon size={18} className={styles.icon} aria-hidden="true" />
                <div className={styles.text}>
                  {t.title && <strong>{t.title}</strong>}
                  <span>{t.message}</span>
                </div>
                <IconButton
                  label="Dismiss notification"
                  size="sm"
                  icon={<X />}
                  onClick={() => dismiss(t.id)}
                />
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}
