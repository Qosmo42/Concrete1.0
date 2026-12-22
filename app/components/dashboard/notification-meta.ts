// app/components/dashboard/notification-meta.ts
import { Bell, ShieldCheck, Megaphone, Sparkles } from "lucide-react";
import { notificationType } from "@/app/types/notification.type";

export type Tone = "warning" | "success" | "brand";

export function getNotificationMeta(n: notificationType): {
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

export const toneBadge: Record<Tone, "accent" | "success" | "brand"> = {
  warning: "accent",
  success: "success",
  brand: "brand",
};

export const toneLabel: Record<Tone, string> = {
  warning: "مهم",
  success: "جدید",
  brand: "اطلاع",
};
