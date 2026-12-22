import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "./button";

/** Minimal modal built on the native <dialog> element (focus trap and Esc for free). */
export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-xl border border-border-strong bg-panel p-0 text-foreground shadow-2xl shadow-black/60 backdrop:bg-black/60"
    >
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto"
          onClick={onClose}
          aria-label="Close"
        >
          <X />
        </Button>
      </div>
      <div className="p-4">{children}</div>
    </dialog>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-[12.5px]">
      <span className="text-muted">{label}</span>
      {children}
      {hint && <span className="text-[11.5px] text-muted-2">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "h-8 rounded-lg border border-border-strong bg-card px-2.5 text-[13px] text-foreground outline-none placeholder:text-muted-3 focus:ring-3 focus:ring-white/6";
