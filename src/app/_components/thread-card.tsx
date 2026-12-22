"use client";

import Image from "next/image";
import Link from "next/link";
import type { ForumThread } from "@/lib/membership-types";
import { formatDateId } from "@/lib/membership";
import { ArrowUpIcon, MessageSquareIcon } from "./icons";
import { MemberBadge } from "./member-badge";

interface ThreadCardProps {
  thread: ForumThread;
  channelName: string;
  replyCount: number;
  upvoted: boolean;
  onUpvote: (threadId: string) => void;
}

export function ThreadCard({
  thread,
  channelName,
  replyCount,
  upvoted,
  onUpvote,
}: ThreadCardProps) {
  return (
    <article className="flex gap-3.5 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/35 sm:gap-4 sm:p-5">
      <button
        type="button"
        onClick={() => onUpvote(thread.id)}
        aria-pressed={upvoted}
        aria-label={`Upvote diskusi ${thread.title}`}
        className={`flex h-14 w-12 shrink-0 flex-col items-center justify-center rounded-xl border text-xs font-semibold transition-colors ${
          upvoted
            ? "border-primary bg-primary text-primary-foreground"
            : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-secondary/60"
        }`}
      >
        <ArrowUpIcon width={15} height={15} />
        <span className="tabular-nums">{thread.upvotes}</span>
      </button>

      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {thread.pinned && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">
              Tersemat
            </span>
          )}
          <span className="rounded-full bg-secondary px-2.5 py-0.5 font-medium text-secondary-foreground">
            {channelName}
          </span>
          <span>{formatDateId(thread.createdAt)}</span>
        </div>

        <Link href={`/forum/${thread.id}`} className="group block space-y-1.5">
          <h3 className="text-base font-semibold leading-snug text-foreground transition-colors group-hover:text-primary">
            {thread.title}
          </h3>
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
            {thread.body}
          </p>
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <Image
              src={thread.authorAvatar}
              alt={thread.authorName}
              width={22}
              height={22}
              className="h-5 w-5 rounded-full object-cover"
            />
            <span className="text-xs font-medium text-foreground">
              {thread.authorName}
            </span>
            <MemberBadge
              tier={thread.authorTier}
              isMentor={thread.authorIsMentor}
              compact
            />
          </div>

          <Link
            href={`/forum/${thread.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
          >
            <MessageSquareIcon width={14} height={14} />
            <span className="tabular-nums">{replyCount} balasan</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
