// app/components/dashboard/notifications.tsx
import { Bell, ShieldCheck, Megaphone, Sparkles } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import {
  notificationResponse,
  notificationType,
} from "@/app/types/notification.type";
import Link from "next/link";

type Tone = "warning" | "success" | "brand";

// نگاشت نوع اعلان به آیکون و لحن (بر اساس محتوا/عنوان یا id)
function getNotificationMeta(n: notificationType): {
  icon: typeof Bell;
  tone: Tone;
} {
  const title = n.title.toLowerCase();

  if (
    title.includes("احراز") ||
    title.includes("تایید") ||
    title.includes("تأیید")
  ) {
    return { icon: ShieldCheck, tone: "warning" };
  }
  if (title.includes("خوش آمد") || title.includes("خوش‌آمد")) {
    return { icon: Sparkles, tone: "success" };
  }
  return { icon: Megaphone, tone: "brand" };
}

const toneBadge: Record<Tone, "accent" | "success" | "brand"> = {
  warning: "accent",
  success: "success",
  brand: "brand",
};

const toneLabel: Record<Tone, string> = {
  warning: "مهم",
  success: "جدید",
  brand: "اطلاع",
};

type Props = {
  notifications: notificationResponse;
};

export function Notifications({ notifications }: Props) {
  const allItems = notifications?.items ?? [];
  const items = allItems.slice(0, 5);
  const count = notifications?.count ?? items.length;

  return (
    <div className="bg-surface rounded-lg border border-ink-200 shadow-sm">
      <div className="flex items-center justify-between p-5 border-b border-ink-200">
        <h3 className="font-bold text-ink-900 flex items-center gap-2">
          <Bell className="size-4 text-zing-600" />
          اعلان‌ها
        </h3>
        <span className="inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-full bg-zing-300 text-ink-900 text-xs font-extrabold ring-1 ring-zing-400/40">
          {count}
        </span>
        <Link
          href="/dashboard/notifications"
          className="text-x text-brand-600 hover:text-brand-800 font-medium"
        >
          مشاهده همه
        </Link>
      </div>

      {items.length === 0 ? (
        <p className="p-6 text-sm text-ink-400 text-center">
          اعلان جدیدی ندارید
        </p>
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
                    <p className="text-xs text-ink-500 mt-0.5 line-clamp-2">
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
    </div>
  );
}
