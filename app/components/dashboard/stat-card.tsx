// app/components/dashboard/stat-card.tsx
import type { LucideIcon } from "lucide-react";
import { cn } from "@/app/lib/utils";

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
  tone?: "brand" | "accent" | "zing" | "success" | "danger";
}

const tones = {
  brand: "bg-brand-50 text-brand-600",
  accent: "bg-accent-50 text-accent-700",
  zing: "bg-zing-200 text-brand-800",
  success: "bg-success/10 text-success",
  danger: "bg-danger/10 text-danger",
};

export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = "brand",
}: StatCardProps) {
  return (
    <div className="bg-surface rounded-lg border border-ink-200 p-5 shadow-sm hover:border-zing-400/50 hover:shadow-md transition-all">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-ink-500 mb-1">{label}</p>
          <p className="text-xl font-extrabold text-ink-900">{value}</p>
          {hint && <p className="text-xs text-ink-400 mt-1">{hint}</p>}
        </div>
        <span
          className={cn(
            "size-11 rounded-lg grid place-items-center shrink-0",
            tones[tone],
          )}
        >
          <Icon className="size-5" />
        </span>
      </div>
    </div>
  );
}