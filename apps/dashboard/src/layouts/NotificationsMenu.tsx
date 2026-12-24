/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, IconButton, Popover, Spinner } from "@openmodmail/ui";
import { listNotifications, markNotificationsRead } from "../api/admin";
import { qk } from "../api/queryKeys";
import type { AppNotification } from "../api/types";
import { timeAgo } from "../lib/format";
import styles from "./Topbar.module.css";

export function NotificationsMenu() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: qk.notifications,
    queryFn: listNotifications,
    refetchInterval: 60_000,
  });
  const markRead = useMutation({
    mutationFn: markNotificationsRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.notifications }),
  });
  const items = q.data ?? [];
  const unread = items.filter((n) => !n.readAt).length;

  const open = (n: AppNotification, close: () => void) => {
    close();
    if (typeof n.data.ticketId === "string") navigate(`/inbox/${n.data.ticketId}`);
  };

  return (
    <Popover
      label="Notifications"
      trigger={
        <IconButton
          label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
          icon={
            <span className={styles.bellWrap}>
              <Bell />
              {unread > 0 && (
                <span className={styles.count} aria-hidden="true">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </span>
          }
        />
      }
    >
      {(close) => (
        <div className={styles.notifPanel}>
          <div className={styles.notifHead}>
            <strong>Notifications</strong>
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<CheckCheck size={14} />}
              disabled={unread === 0}
              loading={markRead.isPending}
              onClick={() => markRead.mutate()}
            >
              Mark all read
            </Button>
          </div>
          {q.isPending ? (
            <div className={styles.notifEmpty}>
              <Spinner label="Loading notifications" />
            </div>
          ) : q.isError ? (
            <div className={styles.notifEmpty}>Couldn’t load notifications.</div>
          ) : items.length === 0 ? (
            <div className={styles.notifEmpty}>You’re all caught up.</div>
          ) : (
            <ul className={styles.notifList}>
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className={styles.notif}
                    data-unread={!n.readAt || undefined}
                    onClick={() => open(n, close)}
                  >
                    <span className={styles.notifTitle}>{n.title}</span>
                    {n.body && <span className={styles.notifBody}>{n.body}</span>}
                    <span className={styles.notifTime}>{timeAgo(n.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Popover>
  );
}
