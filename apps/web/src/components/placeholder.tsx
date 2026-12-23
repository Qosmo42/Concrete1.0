import { cn } from "@oneport-gtm/ui/lib/utils";

import { m } from "@/paraglide/messages.js";

interface PlaceholderProps {
  className?: string;
}

export function Placeholder({ className }: PlaceholderProps) {
  return (
    <div
      aria-label={m.placeholder_label()}
      className={cn(
        "border-border bg-muted/20 relative min-h-40 w-full overflow-hidden rounded-xl border border-dashed",
        className
      )}
      data-slot="placeholder"
      role="img"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            "repeating-linear-gradient(135deg, transparent 0, transparent 8px, var(--border) 8px, var(--border) 9px)",
        }}
      />
    </div>
  );
}
