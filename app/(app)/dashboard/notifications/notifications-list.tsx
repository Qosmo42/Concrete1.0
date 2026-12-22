"use client";

import Link from "next/link";
import { ArrowRight, Bell, ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { notificationResponse } from "@/app/types/notification.type";
import {
  getNotificationMeta,
  toneBadge,
  toneLabel,
} from "@/app/components/dashboard/notification-meta";

type Props = {
  notifications: notificationResponse;
  page: number;
  pageSize: number;
};

export function NotificationsList({ notifications, page, pageSize }: Props) {
  const items = notifications?.items ?? [];
  const totalCount = notifications?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const prevHref = `/dashboard/notifications?page=${Math.max(1, page - 1)}`;
  const nextHref = `/dashboard/notifications?page=${Math.min(totalPages, page + 1)}`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900 transition-colors"
        >
          <ArrowRight className="size-4" />
          بازگشت به داشبورد
        </Link>
      </div>

      <div className="bg-surface rounded-lg border border-ink-200 shadow-sm">
        <div className="flex items-center justify-between p-5 border-b border-ink-200">
          <h3 className="font-bold text-ink-900 flex items-center gap-2">
            <Bell className="size-4 text-zing-600" />
            همه اعلان‌ها
          </h3>
          <span className="inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-full bg-zing-300 text-ink-900 text-xs font-extrabold ring-1 ring-zing-400/40">
            {totalCount}
          </span>
        </div>

        {items.length === 0 ? (
          <p className="p-6 text-sm text-ink-400 text-center">اعلانی ندارید</p>
        ) : (
          <ul className="divide-y divide-ink-200">
            {items.map((n) => {
              const { icon: Icon, tone } = getNotificationMeta(n);
              return (
                <li
                  key={n.id}
                  className="flex items-start gap-3 p-4 hover:bg-zing-50 transition-colors"
                >
                  <span className="size-9 rounded-lg bg-zing-200 text-brand-800 grid place-items-center shrink-0 ring-1 ring-zing-300/40">
                    <Icon className="size-4" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-ink-900 leading-relaxed">
                      {n.title}
                    </p>
                    {n.content && (
                      <p className="text-xs text-ink-500 mt-1 leading-relaxed">
                        {n.content}
                      </p>
                    )}
                  </div>
                  <Badge
                    variant={toneBadge[tone]}
                    className="shrink-0 text-[10px]"
                  >
                    {toneLabel[tone]}
                  </Badge>
                </li>
              );
            })}
          </ul>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-2 p-4 border-t border-ink-200">
            <Link
              href={prevHref}
              aria-disabled={page === 1}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm transition-colors ${
                page === 1
                  ? "pointer-events-none opacity-40 text-ink-400"
                  : "text-ink-700 hover:bg-zing-50"
              }`}
            >
              <ChevronRight className="size-4" />
              قبلی
            </Link>

            <span className="text-xs text-ink-500">
              صفحه {page} از {totalPages}
            </span>

            <Link
              href={nextHref}
              aria-disabled={page === totalPages}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm transition-colors ${
                page === totalPages
                  ? "pointer-events-none opacity-40 text-ink-400"
                  : "text-ink-700 hover:bg-zing-50"
              }`}
            >
              بعدی
              <ChevronLeft className="size-4" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
