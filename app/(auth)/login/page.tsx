// app/(auth)/login/page.tsx
import Link from "next/link";
import { AuthShell } from "@/app/components/auth/auth-shell";
import { Spinner } from "@/app/components/ui/spinner";
import { LoginForm } from "@/app/components/auth/Login";
import { Suspense } from "react";

export const metadata = {
  title: "ورود به حساب",
  description: "برای ادامه، شماره موبایل و رمز عبورت رو وارد کن",
};

export default function LoginPage() {
  return (
    <AuthShell
      title="ورود به حساب"
      description="برای ادامه، شماره موبایل و رمز عبورت رو وارد کن"
      footer={
        <>
          حساب نداری؟{" "}
          <Link
            href="/register"
            className="text-brand-600 hover:text-zing-600 font-semibold"
          >
            ثبت‌نام کن
          </Link>
        </>
      }
    >
      <Suspense
        fallback={
          <div className="h-64 grid place-items-center">
            <Spinner className="size-8" />
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
