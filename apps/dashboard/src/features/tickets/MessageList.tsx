/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Fragment, useLayoutEffect, useRef } from "react";
import { Button, EmptyState, Spinner } from "@openmodmail/ui";
import { MessageSquare } from "lucide-react";
import type { Message } from "../../api/types";
import { dayKey, dayLabel } from "../../lib/format";
import { MessageItem } from "./MessageItem";
import styles from "./Conversation.module.css";

interface MessageListProps {
  messages: Message[];
  loading: boolean;
  hasEarlier: boolean;
  loadingEarlier: boolean;
  onLoadEarlier: () => void;
  canRetry: boolean;
  retryingId: string | null;
  onRetry: (messageId: string) => void;
}

const NEAR_BOTTOM_PX = 120;

export function MessageList({
  messages,
  loading,
  hasEarlier,
  loadingEarlier,
  onLoadEarlier,
  canRetry,
  retryingId,
  onRetry,
}: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const prev = useRef({ lastId: "", firstId: "", height: 0, count: 0 });
  const lastId = messages[messages.length - 1]?.id ?? "";
  const firstId = messages[0]?.id ?? "";

  // Auto-scroll on new messages (only if the reader is at the bottom); keep position when older ones are prepended.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const p = prev.current;
    if (p.count === 0) el.scrollTop = el.scrollHeight;
    else if (firstId !== p.firstId && lastId === p.lastId)
      el.scrollTop += el.scrollHeight - p.height;
    else if (lastId !== p.lastId) {
      const nearBottom = p.height - el.clientHeight - el.scrollTop < NEAR_BOTTOM_PX;
      if (nearBottom || messages[messages.length - 1]?.authorType === "STAFF")
        el.scrollTop = el.scrollHeight;
    }
    prev.current = { lastId, firstId, height: el.scrollHeight, count: messages.length };
  }, [firstId, lastId, messages]);

  if (loading)
    return (
      <div className={styles.listState}>
        <Spinner size="lg" label="Loading messages" />
      </div>
    );
  if (messages.length === 0)
    return (
      <div className={styles.listState}>
        <EmptyState
          icon={<MessageSquare size={20} />}
          title="No messages yet"
          description="Messages in this thread will appear here."
        />
      </div>
    );

  return (
    <div
      ref={scroller}
      className={styles.list}
      role="log"
      aria-live="polite"
      aria-label="Conversation"
      tabIndex={0}
    >
      {hasEarlier && (
        <div className={styles.earlier}>
          <Button size="sm" variant="secondary" loading={loadingEarlier} onClick={onLoadEarlier}>
            Load earlier messages
          </Button>
        </div>
      )}
      {messages.map((m, i) => {
        const newDay = i === 0 || dayKey(messages[i - 1]?.createdAt ?? "") !== dayKey(m.createdAt);
        return (
          <Fragment key={m.id}>
            {newDay && (
              <div className={styles.dateSep} role="separator">
                <span>{dayLabel(m.createdAt)}</span>
              </div>
            )}
            <MessageItem
              message={m}
              canRetry={canRetry}
              retrying={retryingId === m.id}
              onRetry={onRetry}
            />
          </Fragment>
        );
      })}
    </div>
  );
}
