// app/(app)/profile/page.tsx
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authApi } from "@/app/lib/auth";
import { ProfileContent } from "./profile-content";
import { ACCESS_COOKIE } from "@/app/utils/config";
import type { UserResponse } from "@/app/types/auth";

export const metadata = {
  title: "پروفایل من | کوی یار",
  description: "مشاهده و ویرایش اطلاعات حساب کاربری در کوی یار",
};

export default async function ProfilePage() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value;

  if (!accessToken) {
    redirect("/login");
  }

  try {
    const me = await authApi.me(accessToken);

    // نگاشت (Map) کردن تایپ UserOut به UserResponse برای هماهنگی با کانتکست
    const initialUser: UserResponse = {
      phone: me.phone,
      username: me.username,
      email: me.email ?? "",
      role: me.role as UserResponse["role"],
      is_staff: me.is_staff,
      is_verified: me.is_verified,
      first_name: me.first_name,
      last_name: me.last_name
    };

    return <ProfileContent userData={initialUser} token={accessToken} />;
  } catch (error) {
    console.log(error);
    // اگر توکن نامعتبر بود
    redirect("/login");
  }
}
