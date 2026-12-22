// app/components/ui/input.tsx
"use client";

import * as React from "react";
import { cn } from "@/app/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
  icon?: React.ReactNode;
  iconPosition?: "start" | "end";
  dir?: "rtl" | "ltr";
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      error = false,
      icon,
      iconPosition = "start",
      dir = "rtl",
      ...props
    },
    ref,
  ) => {
    return (
      <div className="relative w-full">
        {icon && iconPosition === "start" && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none">
            {icon}
          </span>
        )}
        <input
          ref={ref}
          dir={dir}
          className={cn(
            "w-full h-12 rounded-lg border bg-surface px-4 text-base text-ink-800",
            "placeholder:text-ink-400 transition-colors",
            "focus:outline-none focus:ring-2 focus:ring-brand-400/40 focus:border-brand-500",
            "disabled:bg-ink-100 disabled:cursor-not-allowed",
            error
              ? "border-danger focus:ring-danger/30 focus:border-danger"
              : "border-ink-200",
            icon && iconPosition === "start" && "pr-11",
            icon && iconPosition === "end" && "pl-11",
            className,
          )}
          {...props}
        />
        {icon && iconPosition === "end" && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none">
            {icon}
          </span>
        )}
      </div>
    );
  },
);

Input.displayName = "Input";
