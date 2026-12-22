"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useAuthSession, useForumState } from "@/app/_hooks/use-membership";
import { canPostInForum, formatDateId, forumData } from "@/lib/membership";
import {
  createForumReply,
  toggleReplyUpvote,
  toggleThreadUpvote,
} from "@/lib/membership-storage";
import { DemoAccountSwitcher } from "@/app/_components/demo-account-switcher";
import { MemberBadge } from "@/app/_components/member-badge";
import {
  ArrowLeftIcon,
  ArrowUpIcon,
  MessageSquareIcon,
} from "@/app/_components/icons";

export function ThreadDetailClient({ threadId }: { threadId: string }) {
  const session = useAuthSession();
  const forumState = useForumState();
  const [replyBody, setReplyBody] = useState("");
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const thread = forumState.threads.find((t) => t.id === threadId);
  const allowPost = canPostInForum(session.tier);

  if (!thread) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-foreground">
          Thread tidak ditemukan
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Diskusi yang Anda cari mungkin sudah dihapus atau berasal dari sesi
          browser lain.
        </p>
        <Link
          href="/forum"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
        >
          <ArrowLeftIcon width={15} height={15} />
          Kembali ke Forum
        </Link>
      </div>
    );
  }

  const channel = forumData.channels.find((c) => c.id === thread.channelId);
  const threadReplies = forumState.replies.filter(
    (r) => r.threadId === thread.id
  );
  const topLevelReplies = threadReplies.filter((r) => r.parentId === null);
  const childRepliesFor = (parentId: string) =>
    threadReplies.filter((r) => r.parentId === parentId);

  const threadUpvoted = forumState.upvotedThreadIds.includes(thread.id);

  const handleSubmitReply = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!allowPost) {
      setError("Silakan masuk terlebih dahulu untuk mengirim balasan.");
      return;
    }
    if (replyBody.trim().length < 5) {
      setError("Balasan minimal 5 karakter.");
      return;
    }
    createForumReply(
      { threadId: thread.id, parentId: replyToId, body: replyBody },
      session
    );
    setReplyBody("");
    setReplyToId(null);
    setError("");
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6 sm:py-14">
      <Link
        href="/forum"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon width={15} height={15} />
        Kembali ke Forum
      </Link>

      {/* Main Thread */}
      <article className="rounded-2xl border border-border bg-card p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {thread.pinned && (
            <span className="rounded-full bg-accent px-2.5 py-0.5 font-semibold text-accent-foreground">
              Tersemat
            </span>
          )}
          <span className="rounded-full bg-secondary px-2.5 py-0.5 font-medium text-secondary-foreground">
            {channel?.name ?? "Umum"}
          </span>
          <span>{formatDateId(thread.createdAt)}</span>
        </div>

        <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          {thread.title}
        </h1>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <Image
            src={thread.authorAvatar}
            alt={thread.authorName}
            width={36}
            height={36}
            className="h-9 w-9 rounded-full object-cover"
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-foreground">
              {thread.authorName}
            </span>
            <MemberBadge
              tier={thread.authorTier}
              isMentor={thread.authorIsMentor}
              compact
            />
          </div>
        </div>

        <p className="mt-6 text-base leading-8 whitespace-pre-line text-foreground">
          {thread.body}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border/70 pt-5">
          <div className="flex flex-wrap gap-1.5">
            {thread.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
              >
                #{tag}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => toggleThreadUpvote(thread.id)}
              aria-pressed={threadUpvoted}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                threadUpvoted
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-foreground hover:bg-muted"
              }`}
            >
              <ArrowUpIcon width={14} height={14} />
              <span className="tabular-nums">{thread.upvotes} Upvote</span>
            </button>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <MessageSquareIcon width={14} height={14} />
              <span className="tabular-nums">
                {threadReplies.length} balasan
              </span>
            </span>
          </div>
        </div>
      </article>

      <DemoAccountSwitcher compact />

      {/* Replies */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-foreground">
          Balasan ({threadReplies.length})
        </h2>

        {topLevelReplies.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
            Belum ada balasan. Jadi yang pertama menanggapi diskusi ini.
          </p>
        ) : (
          <div className="space-y-4">
            {topLevelReplies.map((reply) => {
              const upvoted = forumState.upvotedReplyIds.includes(reply.id);
              const children = childRepliesFor(reply.id);
              return (
                <div
                  key={reply.id}
                  className="rounded-2xl border border-border bg-card p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Image
                        src={reply.authorAvatar}
                        alt={reply.authorName}
                        width={28}
                        height={28}
                        className="h-7 w-7 rounded-full object-cover"
                      />
                      <span className="text-sm font-semibold text-foreground">
                        {reply.authorName}
                      </span>
                      <MemberBadge
                        tier={reply.authorTier}
                        isMentor={reply.authorIsMentor}
                        compact
                      />
                      <span className="text-xs text-muted-foreground">
                        · {formatDateId(reply.createdAt)}
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-foreground">
                    {reply.body}
                  </p>

                  <div className="mt-3 flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => toggleReplyUpvote(reply.id)}
                      aria-pressed={upvoted}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium transition-colors ${
                        upvoted
                          ? "border-primary bg-secondary text-secondary-foreground"
                          : "border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <ArrowUpIcon width={12} height={12} />
                      <span className="tabular-nums">{reply.upvotes}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyToId(reply.id)}
                      className="font-medium text-muted-foreground hover:text-primary"
                    >
                      Balas komentar
                    </button>
                  </div>

                  {children.length > 0 && (
                    <div className="mt-4 space-y-3 border-l-2 border-border pl-4">
                      {children.map((child) => {
                        const childUpvoted =
                          forumState.upvotedReplyIds.includes(child.id);
                        return (
                          <div
                            key={child.id}
                            className="rounded-xl bg-muted/50 p-4"
                          >
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <Image
                                src={child.authorAvatar}
                                alt={child.authorName}
                                width={22}
                                height={22}
                                className="h-5 w-5 rounded-full object-cover"
                              />
                              <span className="font-semibold text-foreground">
                                {child.authorName}
                              </span>
                              <MemberBadge
                                tier={child.authorTier}
                                isMentor={child.authorIsMentor}
                                compact
                              />
                              <span className="text-muted-foreground">
                                · {formatDateId(child.createdAt)}
                              </span>
                            </div>
                            <p className="mt-2 text-sm leading-relaxed text-foreground">
                              {child.body}
                            </p>
                            <button
                              type="button"
                              onClick={() => toggleReplyUpvote(child.id)}
                              aria-pressed={childUpvoted}
                              className={`mt-2 inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium ${
                                childUpvoted
                                  ? "border-primary bg-secondary text-secondary-foreground"
                                  : "border-border text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              <ArrowUpIcon width={11} height={11} />
                              <span className="tabular-nums">
                                {child.upvotes}
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Reply Composer */}
      <section className="rounded-2xl border border-border bg-card p-6">
        {!allowPost ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">
              Masuk dengan akun demo untuk ikut membalas diskusi ini.
            </p>
            <Link
              href="/login"
              className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
            >
              Masuk Sekarang
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmitReply} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="reply-body"
                className="text-sm font-bold text-foreground"
              >
                {replyToId
                  ? "Membalas komentar terpilih"
                  : "Tulis balasan Anda"}
              </label>
              {replyToId && (
                <button
                  type="button"
                  onClick={() => setReplyToId(null)}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Batalkan mode balas bertingkat
                </button>
              )}
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {error}
              </p>
            )}

            <textarea
              id="reply-body"
              rows={3}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              placeholder={`Tulis tanggapan sebagai ${session.name}...`}
              className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            <button
              type="submit"
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              Kirim Balasan
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
