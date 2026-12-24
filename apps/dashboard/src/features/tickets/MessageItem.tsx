/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { AlertTriangle, Download, Lock, Paperclip, RotateCw } from "lucide-react";
import { Avatar, Badge, Button, cx } from "@openmodmail/ui";
import type { MessageSource } from "@openmodmail/shared";
import type { Message } from "../../api/types";
import { formatBytes, formatTime } from "../../lib/format";
import styles from "./Conversation.module.css";

const SOURCE_LABEL: Record<MessageSource, string> = {
  DISCORD: "Discord",
  DASHBOARD: "Dashboard",
  API: "API",
  INTEGRATION: "Integration",
};

export function authorName(m: Message): string {
  if (m.authorType === "SYSTEM") return "System";
  if (m.authorType === "CUSTOMER") return m.authorCustomer?.username ?? m.authorName ?? "Customer";
  if (m.authorType === "API_CLIENT") return m.authorName ?? "API client";
  return m.authorUser?.displayName ?? m.authorName ?? "Staff";
}

function Attachments({ items }: { items: Message["attachments"] }) {
  if (items.length === 0) return null;
  return (
    <ul className={styles.attachments} role="list">
      {items.map((a) => (
        <li key={a.id}>
          <a
            href={a.url}
            target="_blank"
            rel="noopener noreferrer"
            download={a.filename}
            className={styles.attachment}
          >
            <Paperclip size={13} aria-hidden="true" />
            <span className="truncate">{a.filename}</span>
            {a.size !== null && <span className="text-muted">{formatBytes(a.size)}</span>}
            <Download size={13} aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  );
}

function Delivery({
  m,
  canRetry,
  retrying,
  onRetry,
}: {
  m: Message;
  canRetry: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  if (m.authorType !== "STAFF" && m.authorType !== "API_CLIENT") return null;
  if (m.isInternal || m.deliveryStatus === "NOT_APPLICABLE") return null;
  if (m.deliveryStatus === "FAILED") {
    return (
      <div className={styles.failed} role="alert">
        <AlertTriangle size={13} aria-hidden="true" />
        <span>Not delivered to the customer{m.lastError ? `: ${m.lastError}` : ""}</span>
        {canRetry && (
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<RotateCw size={12} />}
            loading={retrying}
            onClick={onRetry}
          >
            Retry
          </Button>
        )}
      </div>
    );
  }
  return (
    <span className={styles.delivery}>
      {m.deliveryStatus === "PENDING" ? "Sending…" : "Delivered"}
    </span>
  );
}

interface MessageItemProps {
  message: Message;
  canRetry: boolean;
  retrying: boolean;
  onRetry: (id: string) => void;
}

export function MessageItem({ message: m, canRetry, retrying, onRetry }: MessageItemProps) {
  const name = authorName(m);
  if (m.authorType === "SYSTEM") {
    return (
      <div className={styles.system}>
        <span>{m.content}</span>
        <time dateTime={m.createdAt}>{formatTime(m.createdAt)}</time>
      </div>
    );
  }
  const kind = m.isInternal
    ? styles.note
    : m.authorType === "CUSTOMER"
      ? styles.customer
      : styles.staff;
  const avatar =
    m.authorType === "CUSTOMER" ? m.authorCustomer?.avatarUrl : m.authorUser?.avatarUrl;
  return (
    <article
      className={cx(styles.message, kind)}
      aria-label={`${m.isInternal ? "Internal note" : "Message"} from ${name}`}
    >
      <Avatar name={name} src={avatar} size="sm" />
      <div className={styles.bubbleCol}>
        <header className={styles.meta}>
          <strong className={styles.author}>{name}</strong>
          {m.authorType === "STAFF" && !m.isInternal && m.publicName && m.publicName !== name && (
            <Badge tone="neutral">Sent as “{m.publicName}”</Badge>
          )}
          {m.isInternal && (
            <Badge tone="warning" icon={<Lock />}>
              Internal note
            </Badge>
          )}
          {m.authorType === "API_CLIENT" && <Badge tone="neutral">API</Badge>}
          <Badge tone="neutral">{SOURCE_LABEL[m.source]}</Badge>
          <time dateTime={m.createdAt} className={styles.time}>
            {formatTime(m.createdAt)}
          </time>
        </header>
        {m.content && <div className={styles.bubble}>{m.content}</div>}
        <Attachments items={m.attachments} />
        <Delivery m={m} canRetry={canRetry} retrying={retrying} onRetry={() => onRetry(m.id)} />
      </div>
    </article>
  );
}
