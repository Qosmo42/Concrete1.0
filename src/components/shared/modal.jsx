"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/hooks/use-preferences";

export function Modal({ open, title, onClose, children, size = "max-w-xl", closeDisabled = false }) {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const { t } = usePreferences();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    const focusable = () =>
      dialog?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      ) ?? [];
    focusable()[0]?.focus();

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!closeDisabled) onCloseRef.current();
      }
      if (event.key !== "Tab") return;
      const elements = focusable();
      if (!elements.length) {
        event.preventDefault();
        dialog?.focus();
        return;
      }
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [open, closeDisabled]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center p-3 sm:p-6">
      <button
        type="button"
        disabled={closeDisabled}
        className="absolute inset-0 cursor-default bg-slate-950/55 backdrop-blur-[2px]"
        aria-label={t.dismissDialog}
        onClick={() => { if (!closeDisabled) onClose(); }}
      />
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex={-1}
        className={`relative z-10 flex max-h-[min(90dvh,52rem)] w-full ${size} flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-2xl`}
      >
        <header className="flex items-center justify-between gap-3 border-b px-5 py-4">
          <h2 id="modal-title" className="text-lg font-semibold">{title}</h2>
          <Button type="button" variant="ghost" size="icon" aria-label={t.closeDialog} disabled={closeDisabled} onClick={onClose}>
            <X size={18} />
          </Button>
        </header>
        <div className="overflow-y-auto p-5">{children}</div>
      </section>
    </div>
  );
}
