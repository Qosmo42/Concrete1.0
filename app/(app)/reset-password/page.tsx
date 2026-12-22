// app/(app)/reset-password/page.tsx
import { cookies } from "next/headers";
import { ResetPasswordContent } from "./reset-password-content";
import { ACCESS_COOKIE } from "@/app/utils/config";
import { redirect } from "next/navigation";

export const metadata = {
  title: "تغییر رمز عبور | کوی یار",
  description: "تغییر رمز عبور برای امنیت حساب کاربری",
};

export default async function ResetPasswordPage() {
  const cookie = await cookies();
  const accessToken = cookie.get(ACCESS_COOKIE)?.value;
  if (!accessToken) {
    redirect("/login");
  }
  return <ResetPasswordContent access={accessToken} />;
}
