"use client";

import Image from "next/image";
import Link from "next/link";
import { useAuthSession } from "@/app/_hooks/use-membership";
import {
  canAccessContent,
  formatDateId,
  generateResourceFileContent,
  getMemberById,
  getTierLabel,
} from "@/lib/membership";
import { toggleSavedContent } from "@/lib/membership-storage";
import type { ContentItem } from "@/lib/membership-types";
import { DemoAccountSwitcher } from "@/app/_components/demo-account-switcher";
import { MemberBadge } from "@/app/_components/member-badge";
import { PaywallGate } from "@/app/_components/paywall-gate";
import {
  ArrowLeftIcon,
  BookmarkIcon,
  CheckIcon,
  ClockIcon,
  DownloadIcon,
  LockIcon,
  UnlockIcon,
  VideoIcon,
} from "@/app/_components/icons";

export function KontenDetailClient({ item }: { item: ContentItem }) {
  const session = useAuthSession();
  const unlocked = canAccessContent(session.tier, item.access);
  const author = getMemberById(item.authorId);
  const isSaved = session.savedContentIds.includes(item.id);

  const handleDownloadResource = (
    label: string,
    fileName: string,
    summary: string
  ): void => {
    const content = generateResourceFileContent(label, fileName, summary);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/konten"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon width={15} height={15} />
          Kembali ke Perpustakaan
        </Link>

        <button
          type="button"
          onClick={() => toggleSavedContent(item.id)}
          aria-pressed={isSaved}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
            isSaved
              ? "border-primary bg-secondary text-secondary-foreground"
              : "border-border bg-card text-foreground hover:bg-muted"
          }`}
        >
          <BookmarkIcon width={14} height={14} filled={isSaved} />
          {isSaved ? "Tersimpan" : "Simpan Materi"}
        </button>
      </div>

      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-secondary px-3 py-1 font-semibold text-secondary-foreground">
            {item.category}
          </span>
          {item.access === "pro" ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-pro/30 bg-pro-surface px-3 py-1 font-semibold text-pro">
              {unlocked ? (
                <UnlockIcon width={12} height={12} />
              ) : (
                <LockIcon width={12} height={12} />
              )}
              {unlocked ? "Terbuka untuk Anda" : "Eksklusif Pro"}
            </span>
          ) : (
            <span className="rounded-full border border-success/30 bg-success-surface px-3 py-1 font-semibold text-success">
              Gratis Terbuka
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <ClockIcon width={13} height={13} />
            {item.durationOrReadTime}
          </span>
          <span className="text-muted-foreground">
            · {formatDateId(item.publishedAt)}
          </span>
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          {item.title}
        </h1>
        <p className="text-base leading-relaxed text-muted-foreground sm:text-lg">
          {item.excerpt}
        </p>

        {author && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Image
              src={author.avatar}
              alt={author.name}
              width={40}
              height={40}
              className="h-10 w-10 rounded-full object-cover"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-foreground">
                  {author.name}
                </span>
                <MemberBadge
                  tier={author.tier}
                  isMentor={author.isMentor}
                  compact
                />
              </div>
              <p className="text-xs text-muted-foreground">{author.role}</p>
            </div>
          </div>
        )}
      </header>

      <div className="mt-8 overflow-hidden rounded-2xl border border-border bg-card">
        <Image
          src={item.cover}
          alt={item.title}
          width={960}
          height={540}
          priority
          className="h-auto w-full object-cover"
        />
      </div>

      {/* Switcher helper */}
      <div className="mt-6">
        <DemoAccountSwitcher compact />
      </div>

      {/* Preview paragraphs always visible */}
      <div className="mt-8 space-y-5 text-base leading-8 text-foreground">
        {item.previewParagraphs.map((paragraph, idx) => (
          <p key={idx}>{paragraph}</p>
        ))}
      </div>

      {!unlocked ? (
        <PaywallGate
          title={item.title}
          keyTakeaways={item.keyTakeaways}
          resourcesCount={item.resources.length}
          currentTierLabel={getTierLabel(session.tier)}
        />
      ) : (
        <div className="mt-8 space-y-8">
          {item.type === "video" && (
            <div className="rounded-2xl border border-primary/25 bg-secondary/50 p-6">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                  <VideoIcon width={20} height={20} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Pemutar Rekaman Anggota (Simulasi)
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {item.durationOrReadTime} · Akses penuh terverifikasi untuk{" "}
                    {getTierLabel(session.tier)}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Catatan segmen dan rangkuman waktu tersedia tepat di bawah ini.
              </p>
            </div>
          )}

          <div className="space-y-5 text-base leading-8 text-foreground">
            {item.fullBody.map((paragraph, idx) => (
              <p key={idx}>{paragraph}</p>
            ))}
          </div>

          {item.keyTakeaways.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-6">
              <h2 className="text-base font-bold text-foreground">
                Poin Kunci untuk Langsung Diterapkan
              </h2>
              <ul className="mt-3 space-y-2.5 text-sm text-foreground">
                {item.keyTakeaways.map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <CheckIcon
                      width={16}
                      height={16}
                      className="mt-0.5 shrink-0 text-success"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {item.resources.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-6">
              <h2 className="text-base font-bold text-foreground">
                Berkas Template &amp; Lampiran Anggota
              </h2>
              <div className="mt-4 space-y-3">
                {item.resources.map((res) => (
                  <div
                    key={res.fileName}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border/80 bg-background p-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">
                        {res.label}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {res.format} · {res.size} — {res.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadResource(
                          res.label,
                          res.fileName,
                          res.summary
                        )
                      }
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                    >
                      <DownloadIcon width={14} height={14} />
                      Unduh {res.format}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <div className="mt-10 flex flex-wrap gap-2 border-t border-border pt-6">
        {item.tags.map((tag) => (
          <span
            key={tag}
            className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground"
          >
            #{tag}
          </span>
        ))}
      </div>
    </article>
  );
}
