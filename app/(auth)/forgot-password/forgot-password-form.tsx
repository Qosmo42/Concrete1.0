// app/(auth)/forgot-password/forgot-password-form.tsx
"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Phone, ArrowLeft, ArrowRight, KeyRound } from "lucide-react";

import { AuthShell } from "@/app/components/auth/auth-shell";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { PasswordInput } from "@/app/components/ui/password-input";
import { FormField } from "@/app/components/ui/form-field";
import { OtpInput } from "@/app/components/ui/otp-input";
import { authApi } from "@/app/lib/auth";
import { ApiError } from "@/app/lib/api";
import { normalizePhone } from "@/app/utils/config";

type Step = "phone" | "reset";

export function ForgotPasswordForm() {
  const router = useRouter();

  const [step, setStep] = React.useState<Step>("phone");
  const [phone, setPhone] = React.useState("");
  const [code, setCode] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [cooldown, setCooldown] = React.useState(0);

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const sendOtp = async (e?: React.FormEvent<HTMLFormElement>) => {
    e?.preventDefault();
    setError(null);
    if (!/^09\d{9}$/.test(phone)) {
      setError("شماره موبایل معتبر نیست");
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.requestOtp({
        phone: normalizePhone(phone),
        otp_type: "reset_password",
      });
      setCooldown(res.otp_time);
      setStep("reset");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "خطای شبکه");
    } finally {
      setLoading(false);
    }
  };

  const submitReset = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (code.length !== 6) return setError("کد ۶ رقمی را کامل وارد کن");
    if (password.length < 8) return setError("رمز عبور حداقل ۸ کاراکتر است");
    if (password !== confirm) return setError("رمزها یکسان نیستند");

    setLoading(true);
    try {
      await authApi.verifyResetPassword({
        phone: normalizePhone(phone),
        password,
        confirm_password: confirm,
        code,
      });
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "خطای شبکه");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title={step === "phone" ? "فراموشی رمز عبور" : "تعیین رمز جدید"}
      description={
        step === "phone"
          ? "شماره موبایلت رو وارد کن تا کد بازیابی برات ارسال بشه"
          : `کد ۶ رقمی به ${phone} ارسال شد`
      }
      badge={
        step === "reset" ? (
          <span className="size-16 rounded-full bg-zing-200 text-brand-800 grid place-items-center ring-1 ring-zing-400/50">
            <KeyRound className="size-8" />
          </span>
        ) : undefined
      }
      footer={
        step === "phone" ? (
          <Link
            href="/login"
            className="text-brand-600 hover:text-zing-600 font-semibold inline-flex items-center gap-1"
          >
            <ArrowRight className="size-4" />
            بازگشت به ورود
          </Link>
        ) : undefined
      }
    >
      {step === "phone" ? (
        <form onSubmit={sendOtp} className="space-y-4">
          <FormField label="شماره موبایل" required>
            <Input
              type="tel"
              inputMode="numeric"
              placeholder="09xxxxxxxxx"
              value={phone}
              onChange={(e) =>
                setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))
              }
              icon={<Phone className="size-4" />}
              dir="ltr"
              error={!!error}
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
            className="mt-2 bg-zing-300 text-ink-900 hover:bg-zing-400 shadow-zing font-bold"
          >
            دریافت کد بازیابی
            <ArrowLeft className="size-4" />
          </Button>
        </form>
      ) : (
        <form onSubmit={submitReset} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink-700">
              کد تأیید
            </label>
            <OtpInput
              value={code}
              onChange={setCode}
              disabled={loading}
              error={!!error}
            />
          </div>

          <FormField label="رمز عبور جدید" required>
            <PasswordInput
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={!!error}
            />
          </FormField>

          <FormField label="تکرار رمز عبور" required>
            <PasswordInput
              placeholder="••••••••"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              error={!!error}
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
            className="mt-2 bg-zing-300 text-ink-900 hover:bg-zing-400 shadow-zing font-bold"
          >
            تغییر رمز و ورود
          </Button>

          <div className="flex items-center justify-between text-sm pt-1">
            <button
              type="button"
              onClick={() => {
                setStep("phone");
                setCode("");
                setPassword("");
                setConfirm("");
                setError(null);
              }}
              className="text-ink-500 hover:text-ink-700 inline-flex items-center gap-1"
            >
              <ArrowRight className="size-4" />
              تغییر شماره
            </button>

            <button
              type="button"
              disabled={cooldown > 0 || loading}
              onClick={() => sendOtp()}
              className="text-brand-600 hover:text-zing-600 font-medium disabled:text-ink-400"
            >
              {cooldown > 0 ? `ارسال مجدد (${cooldown}s)` : "ارسال مجدد کد"}
            </button>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
