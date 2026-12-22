// app/dashboard/dashboard-content.tsx
"use client";

import Link from "next/link";
import {
  ShieldCheck,
  ShieldAlert,
  BadgeCheck,
  Sparkles,
  ArrowLeft,
} from "lucide-react";

import { StatCard } from "@/app/components/dashboard/stat-card";
import { QuickActions } from "@/app/components/dashboard/quick-actions";
import { Notifications } from "@/app/components/dashboard/notifications";
import { Button } from "@/app/components/ui/button";
import { UserOut } from "@/app/types/auth";
import { notificationResponse } from "@/app/types/notification.type";

interface DashboardContentProps {
  user: UserOut;
  notifications: notificationResponse;
}

export function DashboardContent({
  user,
  notifications,
}: DashboardContentProps) {
  const isManager = user?.role === "Manager";

  return (
    <div className="space-y-6">
      {/* ─── Welcome banner ─── */}
      <div className="relative overflow-hidden rounded-lg bg-gradient-to-br from-brand-600 to-brand-800 text-white p-6 sm:p-8 shadow-lg">
        <div className="absolute -top-16 -left-16 size-56 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-16 -right-16 size-56 rounded-full bg-accent-500/20 blur-2xl" />

        <div className="relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm text-white/70 mb-1">
              {isManager ? "مدیر ساختمان" : "ساکن"} گرامی
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold">
              خوش آمدی، {user?.username || user?.phone} 👋
            </h1>
            <p className="text-sm text-white/70 mt-1">
              اینجا می‌تونی وضعیت حساب، اعلان‌ها و دسترسی‌های سریعت رو ببینی
            </p>
          </div>

          <Link href="/profile">
            <Button
              variant="accent"
              size="md"
              className="!text-ink-900 font-bold"
            >
              پروفایل من
              <ArrowLeft className="size-4" />
            </Button>
          </Link>
        </div>
      </div>

      {/* ─── Stat cards ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          icon={BadgeCheck}
          label="نقش شما"
          value={isManager ? "مدیر ساختمان" : "ساکن"}
          hint="از زمان عضویت"
          tone={isManager ? "accent" : "brand"}
        />

        <StatCard
          icon={user?.role ? ShieldCheck : ShieldAlert}
          label="وضعیت احراز هویت"
          value={user.is_verified ? "تایید شده" : "تأیید نشده"}
          hint={user.is_verified ? "تایید" : "با کد ملی تأیید کنید"}
          tone="danger"
        />

        <StatCard
          icon={Sparkles}
          label="عضویت"
          value="فعال"
          hint="از ابتدای کوی یار"
          tone="success"
        />
      </div>

      {/* ─── Quick actions ─── */}
      <section>
        <h2 className="text-lg font-bold text-ink-900 mb-3">دسترسی سریع</h2>
        <QuickActions />
      </section>

      {/* ─── Notifications ─── */}
      <section>
        <Notifications notifications={notifications} />
      </section>
    </div>
  );
}
