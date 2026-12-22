// app/components/ui/badge.tsx
import * as React from "react";
import { cn } from "@/app/lib/utils";

type BadgeVariant =
  | "default"
  | "brand"
  | "accent"
  | "success"
  | "danger"
  | "outline";

const variants: Record<BadgeVariant, string> = {
  default: "bg-ink-100 text-ink-700",
  brand: "bg-brand-100 text-brand-700",
  accent: "bg-accent-100 text-accent-700",
  success: "bg-success/10 text-success",
  danger: "bg-danger/10 text-danger",
  outline: "border border-ink-200 text-ink-700",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({
  className,
  variant = "default",
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-xs font-medium",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
