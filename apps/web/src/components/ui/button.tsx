import { type VariantProps, cva } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5",
  {
    variants: {
      variant: {
        primary: "bg-foreground text-background hover:bg-zinc-200",
        outline:
          "border border-border bg-panel text-foreground-soft hover:bg-elevated hover:text-foreground",
        ghost: "text-muted hover:bg-elevated hover:text-foreground",
        danger: "border border-danger/30 text-danger hover:bg-danger/10",
      },
      size: {
        md: "h-[30px] px-3 text-[13px]",
        sm: "h-[26px] px-2.5 text-xs",
        icon: "size-[26px] rounded-md",
      },
    },
    defaultVariants: { variant: "outline", size: "md" },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}
