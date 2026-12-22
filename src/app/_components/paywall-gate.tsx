"use client";

import Link from "next/link";
import { switchDemoAccount } from "@/lib/membership-storage";
import { CrownIcon, LockIcon, UnlockIcon } from "./icons";

interface PaywallGateProps {
  title: string;
  keyTakeaways: string[];
  resourcesCount: number;
  currentTierLabel: string;
}

export function PaywallGate({
  title,
  keyTakeaways,
  resourcesCount,
  currentTierLabel,
}: PaywallGateProps) {
  return (
    <section
      aria-label="Akses konten eksklusif"
      className="relative mt-8 overflow-hidden rounded-2xl border border-pro/35 bg-card p-6 shadow-sm sm:p-8"
    >
      <div className="pointer-events-none absolute -top-20 -right-20 h-48 w-48 rounded-full bg-pro-surface opacity-70 blur-3xl" />

      <div className="relative space-y-5">
        <div className="inline-flex items-center gap-2 rounded-full border border-pro/30 bg-pro-surface px-3 py-1 text-xs font-semibold text-pro">
          <LockIcon width={13} height={13} />
          Konten Eksklusif Member Pro
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Buka lanjutan &ldquo;{title}&rdquo;
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Status akun Anda saat ini:{" "}
            <strong className="text-foreground">{currentTierLabel}</strong>.
            Upgrade ke paket Pro Bulanan atau Pro Tahunan untuk membaca seluruh
            pembahasan mendalam
            {resourcesCount > 0
              ? ` dan mengunduh ${resourcesCount} berkas template siap pakai.`
              : "."}
          </p>
        </div>

        {keyTakeaways.length > 0 && (
          <div className="rounded-xl border border-border bg-muted/50 p-4">
            <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Yang Anda dapatkan di dalam materi ini
            </p>
            <ul className="space-y-1.5 text-sm text-foreground">
              {keyTakeaways.map((point) => (
                <li key={point} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-pro" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            href="/langganan"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            <CrownIcon width={16} height={16} />
            Lihat Paket Langganan
          </Link>
          <button
            type="button"
            onClick={() => switchDemoAccount("pro_yearly")}
            className="inline-flex items-center gap-2 rounded-xl border border-pro/40 bg-pro-surface px-4 py-2.5 text-sm font-semibold text-pro transition-opacity hover:opacity-90"
          >
            <UnlockIcon width={16} height={16} />
            Coba Akun Demo Pro
          </button>
          <Link
            href="/login"
            className="px-2 py-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Masuk akun lain
          </Link>
        </div>
      </div>
    </section>
  );
}
