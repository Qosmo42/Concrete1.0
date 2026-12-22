// app/dashboard/page.tsx
import { cookies } from "next/headers";
import { DashboardContent } from "./dashboard-content";
import { ACCESS_COOKIE, baseUrl } from "@/app/utils/config";
import { authApi } from "@/app/lib/auth";
import { redirect } from "next/navigation";
import { notificationResponse } from "@/app/types/notification.type";

export const metadata = {
  title: "پنل کاربری | کوی یار",
  description: "داشبورد مدیریت حساب و دسترسی‌های شما در کوی یار",
};

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value;

  if (!accessToken) {
    redirect("/login");
  }

  try {
    const [userData, notifRes] = await Promise.all([
      authApi.me(accessToken),
      fetch(`${baseUrl}/notification/notifications`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }),
    ]);

    if (!notifRes.ok) {
      throw new Error(`Notification fetch failed: ${notifRes.status}`);
    }

    const notifications: notificationResponse = await notifRes.json();

    return <DashboardContent user={userData} notifications={notifications} />;
  } catch (error) {
    console.error(error);
    redirect("/login");
  }
}
