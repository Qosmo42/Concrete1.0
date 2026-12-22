"use client";

import { useAuthSession } from "@/app/_hooks/use-membership";
import { membersData } from "@/lib/membership";
import { switchDemoAccount } from "@/lib/membership-storage";
import type { MembershipTier } from "@/lib/membership-types";
import { CheckIcon, CrownIcon } from "./icons";

interface DemoAccountSwitcherProps {
  compact?: boolean;
  onSwitched?: (tier: MembershipTier) => void;
}

export function DemoAccountSwitcher({
  compact = false,
  onSwitched,
}: DemoAccountSwitcherProps) {
  const session = useAuthSession();

  const handleSwitch = (tier: MembershipTier): void => {
    switchDemoAccount(tier);
    onSwitched?.(tier);
  };

  if (compact) {
    return (
      <div className="rounded-xl border border-border bg-card p-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Uji Akses Demo
          </span>
          <span className="text-xs text-muted-foreground">
            Aktif: <strong className="text-foreground">{session.name}</strong>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {membersData.demoAccounts.map((acc) => {
            const active = session.tier === acc.tier;
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => handleSwitch(acc.tier)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-secondary/60"
                }`}
              >
                {(acc.tier === "pro_monthly" || acc.tier === "pro_yearly") && (
                  <CrownIcon width={12} height={12} />
                )}
                {acc.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {membersData.demoAccounts.map((acc) => {
        const active = session.tier === acc.tier;
        return (
          <button
            key={acc.id}
            type="button"
            onClick={() => handleSwitch(acc.tier)}
            className={`group flex flex-col items-start rounded-xl border p-4 text-left transition-all ${
              active
                ? "border-primary bg-secondary/70 shadow-sm"
                : "border-border bg-card hover:border-primary/40 hover:bg-muted/40"
            }`}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                {(acc.tier === "pro_monthly" || acc.tier === "pro_yearly") && (
                  <CrownIcon width={15} height={15} className="text-pro" />
                )}
                {acc.label}
              </span>
              {active && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">
                  <CheckIcon width={11} height={11} />
                  Aktif
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {acc.description}
            </p>
          </button>
        );
      })}
    </div>
  );
}
