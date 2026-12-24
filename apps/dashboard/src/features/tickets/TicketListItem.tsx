/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { Avatar, PriorityBadge, StatusBadge, cx } from "@openmodmail/ui";
import type { TicketListItem as Item } from "../../api/types";
import { timeAgo } from "../../lib/format";
import styles from "./Lists.module.css";

/** Row in the Inbox list. Unread tickets get a dot and bolder text. */
export function TicketListRow({
  ticket: t,
  to,
  selected,
}: {
  ticket: Item;
  to: string;
  selected: boolean;
}) {
  const preview = t.lastMessage
    ? `${t.lastMessage.isInternal ? "Note: " : t.lastMessage.authorType === "CUSTOMER" ? "" : "You: "}${t.lastMessage.content}`
    : "No messages yet";
  return (
    <li>
      <Link
        to={to}
        className={cx(styles.row, selected && styles.selected, t.unread && styles.unread)}
        aria-current={selected ? "true" : undefined}
      >
        <span
          className={styles.dot}
          aria-label={t.unread ? "Unread" : undefined}
          data-unread={t.unread || undefined}
        />
        <Avatar name={t.customer.username} src={t.customer.avatarUrl} size="md" />
        <span className={styles.rowBody}>
          <span className={styles.rowTop}>
            <span className={cx(styles.customer, "truncate")}>{t.customer.username}</span>
            <time dateTime={t.lastMessageAt} className={styles.time}>
              {timeAgo(t.lastMessageAt)}
            </time>
          </span>
          <span className={cx(styles.subject, "truncate")}>
            #{t.number} · {t.subject}
          </span>
          <span className={cx(styles.preview, "truncate")}>
            {t.lastMessage?.isInternal && <Lock size={11} aria-hidden="true" />} {preview}
          </span>
          <span className={styles.badges}>
            <StatusBadge status={t.status} />
            <PriorityBadge priority={t.priority} />
            {t.assignee ? (
              <span className={styles.assignee}>
                <Avatar name={t.assignee.displayName} src={t.assignee.avatarUrl} size="xs" />
                <span className="truncate">{t.assignee.displayName}</span>
              </span>
            ) : (
              <span className="text-xs text-muted">Unassigned</span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}
