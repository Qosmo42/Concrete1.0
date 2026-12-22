// app/(app)/dashboard/notifications/page.tsx
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ACCESS_COOKIE, baseUrl } from "@/app/utils/config";
import { notificationResponse } from "@/app/types/notification.type";
import { NotificationsList } from "./notifications-list";

const PAGE_SIZE = 20;

export const metadata = {
  title: "اعلان‌ها | کوی یار",
  description: "لیست کامل اعلان‌های شما در کوی یار",
};

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value;
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);

  if (!accessToken) redirect("/login");

  try {
    const res = await fetch(
      `${baseUrl}/notification/notifications?page=${page}&page_size=${PAGE_SIZE}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      },
    );

    if (!res.ok) throw new Error(`Notification fetch failed: ${res.status}`);

    const notifications: notificationResponse = await res.json();

    return (
      <NotificationsList
        notifications={notifications}
        page={page}
        pageSize={PAGE_SIZE}
      />
    );
  } catch (error) {
    console.error(error);
    redirect("/login");
  }
}
