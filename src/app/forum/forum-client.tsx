"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useAuthSession, useForumState } from "@/app/_hooks/use-membership";
import {
  canPostInForum,
  countRepliesForThread,
  filterAndSortThreads,
  forumData,
} from "@/lib/membership";
import {
  createForumThread,
  resetForumDemoData,
  toggleThreadUpvote,
} from "@/lib/membership-storage";
import type { ForumSortOption } from "@/lib/membership-types";
import { DemoAccountSwitcher } from "@/app/_components/demo-account-switcher";
import { ThreadCard } from "@/app/_components/thread-card";
import { CloseIcon, PlusIcon, SearchIcon } from "@/app/_components/icons";

export function ForumClient() {
  const session = useAuthSession();
  const forumState = useForumState();
  const [channelId, setChannelId] = useState("ch-all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ForumSortOption>("latest");
  const [showComposer, setShowComposer] = useState(false);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [newChannel, setNewChannel] = useState("ch-monetisasi");
  const [tagsRaw, setTagsRaw] = useState("");
  const [formError, setFormError] = useState("");

  const allowPost = canPostInForum(session.tier);
  const filtered = filterAndSortThreads(
    forumState.threads,
    forumState.replies,
    {
      channelId,
      query,
      sort,
    }
  );

  const channelMap = new Map(forumData.channels.map((c) => [c.id, c.name]));

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!allowPost) {
      setFormError("Silakan masuk terlebih dahulu untuk membuat topik baru.");
      return;
    }
    if (title.trim().length < 8 || body.trim().length < 15) {
      setFormError(
        "Judul minimal 8 karakter dan isi diskusi minimal 15 karakter."
      );
      return;
    }
    const tags = tagsRaw
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    createForumThread({ channelId: newChannel, title, body, tags }, session);
    setTitle("");
    setBody("");
    setTagsRaw("");
    setFormError("");
    setShowComposer(false);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">
            Ruang Diskusi Komunitas
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Forum LingkarKarya
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            Tanyakan tantangan nyata, bagikan eksperimen, atau minta masukan
            halaman produk dari sesama anggota &amp; mentor.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowComposer((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            {showComposer ? (
              <CloseIcon width={16} height={16} />
            ) : (
              <PlusIcon width={16} height={16} />
            )}
            {showComposer ? "Tutup Form" : "Buat Thread Baru"}
          </button>
        </div>
      </div>

      <DemoAccountSwitcher compact />

      {showComposer && (
        <section className="rounded-2xl border border-primary/30 bg-card p-6">
          {!allowPost ? (
            <div className="space-y-3 text-sm">
              <p className="font-semibold text-foreground">
                Masuk dulu untuk mulai membuat thread
              </p>
              <p className="text-muted-foreground">
                Saat ini Anda melihat sebagai Tamu. Pilih akun demo Member
                Gratis atau Pro di atas, atau buka halaman login.
              </p>
              <Link
                href="/login"
                className="inline-flex rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                Buka Halaman Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-foreground">
                  Tulis topik diskusi baru
                </h2>
                <span className="text-xs text-muted-foreground">
                  Posting sebagai{" "}
                  <strong className="text-foreground">{session.name}</strong>
                </span>
              </div>

              {formError && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                >
                  {formError}
                </p>
              )}

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="thr-title"
                    className="text-xs font-semibold text-foreground"
                  >
                    Judul Diskusi *
                  </label>
                  <input
                    id="thr-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Contoh: Strategi menjaga anggota aktif di bulan ketiga?"
                    className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="thr-channel"
                    className="text-xs font-semibold text-foreground"
                  >
                    Channel
                  </label>
                  <select
                    id="thr-channel"
                    value={newChannel}
                    onChange={(e) => setNewChannel(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground"
                  >
                    {forumData.channels
                      .filter((c) => c.id !== "ch-all")
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="thr-body"
                  className="text-xs font-semibold text-foreground"
                >
                  Isi Diskusi *
                </label>
                <textarea
                  id="thr-body"
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Ceritakan konteks, percobaan yang sudah dilakukan, dan pertanyaan spesifik Anda..."
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="thr-tags"
                  className="text-xs font-semibold text-foreground"
                >
                  Tag (pisahkan dengan koma)
                </label>
                <input
                  id="thr-tags"
                  type="text"
                  value={tagsRaw}
                  onChange={(e) => setTagsRaw(e.target.value)}
                  placeholder="Retensi, Onboarding, Pricing"
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground"
                />
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="submit"
                  className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
                >
                  Terbitkan Thread
                </button>
                <button
                  type="button"
                  onClick={() => setShowComposer(false)}
                  className="rounded-xl border border-border px-4 py-2.5 text-sm font-medium text-foreground"
                >
                  Batal
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Sidebar channels */}
        <aside className="space-y-3 lg:col-span-3">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Channel Topik
          </p>
          <div className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            {forumData.channels.map((ch) => {
              const active = channelId === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setChannelId(ch.id)}
                  className={`rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                    active
                      ? "bg-secondary text-secondary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <span className="block">{ch.name}</span>
                  <span className="hidden text-xs font-normal text-muted-foreground lg:block">
                    {ch.description}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => resetForumDemoData()}
            className="mt-4 hidden text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline lg:inline-block"
          >
            Reset diskusi ke data demo
          </button>
        </aside>

        {/* Thread list */}
        <div className="space-y-4 lg:col-span-9">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <SearchIcon
                width={16}
                height={16}
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari thread, topik, atau penulis..."
                aria-label="Cari diskusi forum"
                className="w-full rounded-xl border border-input bg-card py-2.5 pr-4 pl-10 text-sm text-foreground placeholder:text-muted-foreground/70"
              />
            </div>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as ForumSortOption)}
              aria-label="Urutkan diskusi"
              className="rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground"
            >
              <option value="latest">Terbaru</option>
              <option value="popular">Upvote Terbanyak</option>
              <option value="most_discussed">Paling Ramai</option>
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
              <p className="text-sm font-medium text-foreground">
                Belum ada thread yang cocok dengan pencarian Anda.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((thread) => (
                <ThreadCard
                  key={thread.id}
                  thread={thread}
                  channelName={channelMap.get(thread.channelId) ?? "Umum"}
                  replyCount={countRepliesForThread(
                    forumState.replies,
                    thread.id
                  )}
                  upvoted={forumState.upvotedThreadIds.includes(thread.id)}
                  onUpvote={toggleThreadUpvote}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
