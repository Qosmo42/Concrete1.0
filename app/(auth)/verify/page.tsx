// app/(auth)/verify/page.tsx
import { cookies } from "next/headers";
import { authApi } from "@/app/lib/auth";
import { VerifyForm } from "./verify-form";
import { AuthShell } from "@/app/components/auth/auth-shell";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { ACCESS_COOKIE } from "@/app/utils/config";
import { redirect } from "next/navigation";

export const metadata = {
  title: "احراز هویت | کوی یار",
  description: "احراز هویت با کد ملی",
};

export default async function VerifyPage() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value;
  if (!accessToken) {
    redirect("/login");
  }
  let isVerified = false;

  if (accessToken) {
    try {
      const res = await authApi.userVerifyStatus(accessToken);
      isVerified = res.is_verify_phone_and_nation_code;
    } catch (error) {
      console.log(error);
      isVerified = false;
    }
  }

  if (isVerified) {
    return (
      <AuthShell
        title="احراز هویت موفق"
        description="شماره موبایل و کد ملی شما با موفقیت تأیید شد"
        badge={
          <span className="size-16 rounded-full bg-zing-200 text-brand-800 grid place-items-center ring-1 ring-zing-400/50">
            <ShieldCheck className="size-8" />
          </span>
        }
      >
        <div className="text-center space-y-4 py-2">
          <p className="text-sm text-ink-500 leading-relaxed">
            شما از قبل درخواست داده‌اید و احراز هویت شما تایید شده است.
          </p>
          <Link
            href="/dashboard"
            className="inline-block w-full rounded-lg bg-zing-300 px-4 py-3 text-ink-900 font-bold hover:bg-zing-400 transition-colors text-center mt-4"
          >
            رفتن به پنل کاربری
          </Link>
        </div>
      </AuthShell>
    );
  }

  return <VerifyForm access={accessToken} />;
}
