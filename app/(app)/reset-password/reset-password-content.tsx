// app/(app)/reset-password/reset-password-content.tsx
"use client";

import { useRouter } from "next/navigation";
import { KeyRound, CheckCircle2 } from "lucide-react";

import { authApi } from "@/app/lib/auth";
import { ApiError } from "@/app/lib/api";
import { Button } from "@/app/components/ui/button";
import { PasswordInput } from "@/app/components/ui/password-input";
import { FormField } from "@/app/components/ui/form-field";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/app/components/ui/card";
import { useState, SubmitEvent } from "react";

interface Props {
  access: string;
}

export function ResetPasswordContent({ access }: Props) {
  const router = useRouter();

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!access) {
      setError("ابتدا وارد حساب شوید");
      return;
    }
    if (newPassword.length < 8)
      return setError("رمز عبور جدید حداقل ۸ کاراکتر است");
    if (newPassword !== confirm) return setError("رمزهای جدید یکسان نیستند");
    if (oldPassword === newPassword)
      return setError("رمز جدید باید با رمز قبلی متفاوت باشد");

    setLoading(true);
    try {
      await authApi.resetPassword(
        {
          old_password: oldPassword,
          new_password: newPassword,
          confirm_password: confirm,
        },
        access,
      );
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("خطای شبکه. دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="max-w-md mx-auto">
        <Card className="text-center overflow-hidden">
          <div className="h-1 bg-gradient-to-l from-zing-300 via-zing-400 to-brand-400" />
          <CardContent className="py-10 space-y-4">
            <div className="mx-auto size-16 rounded-full bg-zing-200 text-brand-800 grid place-items-center ring-1 ring-zing-400/50">
              <CheckCircle2 className="size-9" />
            </div>
            <h2 className="text-2xl font-bold text-ink-900">
              رمز عبور تغییر کرد
            </h2>
            <p className="text-sm text-ink-500">
              رمز عبور شما با موفقیت به‌روزرسانی شد.
            </p>
            <Button
              fullWidth
              size="lg"
              className="mt-2 bg-zing-300 text-ink-900 hover:bg-zing-400 shadow-zing font-bold"
              onClick={() => router.push("/dashboard")}
            >
              بازگشت به پنل
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto space-y-6">
      <div className="text-center">
        <div className="mx-auto size-14 rounded-full bg-zing-200 text-brand-800 grid place-items-center mb-3 ring-1 ring-zing-400/50">
          <KeyRound className="size-7" />
        </div>
        <h1 className="text-2xl font-bold text-ink-900">تغییر رمز عبور</h1>
        <p className="text-sm text-ink-500 mt-1">
          برای امنیت حساب، رمز عبور خود را دوره‌ای تغییر دهید
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">اطلاعات رمز</CardTitle>
          <CardDescription>
            رمز جدید حداقل ۸ کاراکتر و متفاوت از رمز قبلی باشد
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <FormField label="رمز عبور فعلی" required>
              <PasswordInput
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="••••••••"
              />
            </FormField>

            <FormField label="رمز عبور جدید" required>
              <PasswordInput
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
              />
            </FormField>

            <FormField label="تکرار رمز جدید" required>
              <PasswordInput
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="••••••••"
              />
            </FormField>

            {error && (
              <div className="rounded-lg bg-danger/10 text-danger text-sm px-3 py-2">
                {error}
              </div>
            )}

            <Button
              type="submit"
              fullWidth
              size="lg"
              loading={loading}
              className="bg-zing-300 text-ink-900 hover:bg-zing-400 shadow-zing font-bold"
            >
              تغییر رمز عبور
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
