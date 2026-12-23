import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-sm px-2 py-0.5 text-xs font-medium tracking-wide",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]",
        secondary:
          "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]",
        success:
          "bg-[var(--accent-forest-soft)] text-[var(--accent-forest)]",
        warning:
          "bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]",
        outline:
          "border border-[var(--border-hairline)] text-[var(--ink-secondary)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant, className }))} {...props} />
  );
}
