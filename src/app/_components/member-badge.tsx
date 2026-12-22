import { CrownIcon, ShieldIcon } from "./icons";
import type { MembershipTier } from "@/lib/membership-types";

interface MemberBadgeProps {
  tier: MembershipTier;
  isMentor?: boolean;
  compact?: boolean;
}

export function MemberBadge({ tier, isMentor, compact }: MemberBadgeProps) {
  const tierStyles: Record<MembershipTier, string> = {
    pro_yearly:
      "bg-pro-surface text-pro border-pro/30 dark:bg-pro-surface dark:text-pro",
    pro_monthly:
      "bg-secondary text-secondary-foreground border-primary/25 dark:bg-secondary",
    free: "bg-muted text-muted-foreground border-border",
    guest: "bg-muted/60 text-muted-foreground border-border",
  };

  const label =
    tier === "pro_yearly"
      ? compact
        ? "Pro Tahunan"
        : "Member Pro Tahunan"
      : tier === "pro_monthly"
        ? compact
          ? "Pro"
          : "Member Pro Bulanan"
        : tier === "free"
          ? compact
            ? "Gratis"
            : "Member Gratis"
          : "Tamu";

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none whitespace-nowrap ${tierStyles[tier]}`}
      >
        {(tier === "pro_yearly" || tier === "pro_monthly") && (
          <CrownIcon width={11} height={11} />
        )}
        {label}
      </span>
      {isMentor && (
        <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success-surface px-2 py-0.5 text-[11px] font-medium leading-none text-success whitespace-nowrap">
          <ShieldIcon width={11} height={11} />
          Mentor
        </span>
      )}
    </span>
  );
}
