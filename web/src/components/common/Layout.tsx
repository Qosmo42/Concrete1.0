import type { ReactNode } from "react";
import { cn } from "@/utils/cn";

type SpaceSize = "none" | "xs" | "sm" | "md" | "lg" | "xl" | "2xl";

const gaps: Record<SpaceSize, string> = {
  none: "gap-0",
  xs: "gap-1",
  sm: "gap-2",
  md: "gap-3",
  lg: "gap-4",
  xl: "gap-5",
  "2xl": "gap-6",
};

const aligns = {
  start: "items-start",
  center: "items-center",
  end: "items-end",
  stretch: "items-stretch",
} as const;

const justifies = {
  start: "justify-start",
  center: "justify-center",
  end: "justify-end",
  between: "justify-between",
} as const;

export function Inline({
  gap = "sm",
  align = "center",
  justify,
  wrap = true,
  className,
  children,
}: {
  gap?: SpaceSize;
  align?: keyof typeof aligns;
  justify?: keyof typeof justifies;
  wrap?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex",
        wrap ? "flex-wrap" : "flex-nowrap",
        gaps[gap],
        aligns[align],
        justify && justifies[justify],
        className,
      )}
    >
      {children}
    </div>
  );
}
