import type { ReactNode } from "react";
import { cn } from "@/utils/cn";

type StatusTone = "neutral" | "accent" | "success" | "warning" | "danger";

export function StatusTag({
  tone = "neutral",
  size = "md",
  dot = false,
  className,
  children,
}: {
  tone?: StatusTone;
  size?: "md" | "sm";
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn("status-tag", className)} data-tone={tone} data-size={size}>
      {dot && <i aria-hidden="true" />}
      {children}
    </span>
  );
}
