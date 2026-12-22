import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/utils/cn";

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  size?: "sm" | "lg";
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function ModalDialog({
  open,
  onClose,
  title,
  size = "sm",
  footer,
  children,
  className,
}: ModalDialogProps) {
  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-900/36 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[var(--radius-xl)] border border-separator bg-surface text-foreground shadow-[var(--surface-shadow)] outline-none",
            size === "lg"
              ? "w-[min(720px,calc(100vw-32px))]"
              : "w-[min(440px,calc(100vw-32px))]",
            className,
          )}
        >
          <div className="flex items-center justify-between gap-4 border-b border-separator px-5 py-4">
            <DialogPrimitive.Title className="text-[15px] font-semibold tracking-tight">
              {title}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              aria-label="关闭"
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-default hover:text-foreground"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && (
            <div className="flex items-center justify-end gap-2 border-t border-separator px-5 py-3.5">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
