// app/(auth)/login/login-form.tsx
"use client";

import * as React from "react";
import Link from "next/link";
import { Phone, ArrowLeft } from "lucide-react";

import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { PasswordInput } from "@/app/components/ui/password-input";
import { FormField } from "@/app/components/ui/form-field";
import { authApi } from "@/app/lib/auth";
import { ApiError } from "@/app/lib/api";
import { normalizePhone } from "@/app/utils/config";
import { saveAuthCookies } from "@/app/actions/auth-actions";

export function LoginForm() {
  const [phone, setPhone] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [errors, setErrors] = React.useState<{
    phone?: string;
    password?: string;
    general?: string;
  }>({});
  const [loading, setLoading] = React.useState(false);

  const submit = async (e: React.SubmitEvent) => {
    e.preventDefault();
    setErrors({});

    const errs: typeof errors = {};
    if (!/^09\d{9}$/.test(phone))
      errs.phone = "شماره موبایل باید با 09 شروع شود و ۱۱ رقم باشد";
    if (password.length < 6) errs.password = "رمز عبور حداقل ۶ کاراکتر است";
    if (Object.keys(errs).length) {
      setErrors(errs);
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.login({
        phone: normalizePhone(phone),
        password,
      });
      saveAuthCookies(res);
    } catch (err) {
      if (err instanceof ApiError) setErrors({ general: err.message });
      else setErrors({ general: "خطای شبکه. لطفاً دوباره تلاش کنید." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormField label="شماره موبایل" error={errors.phone} required>
        <Input
          type="tel"
          inputMode="numeric"
          placeholder="09xxxxxxxxx"
          value={phone}
          onChange={(e) =>
            setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))
          }
          error={!!errors.phone}
          icon={<Phone className="size-4" />}
          dir="ltr"
        />
      </FormField>

      <FormField label="رمز عبور" error={errors.password} required>
        <PasswordInput
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={!!errors.password}
        />
      </FormField>

      <div className="flex items-center justify-end">
        <Link
          href="/forgot-password"
          className="text-sm text-brand-600 hover:text-zing-600 font-medium"
        >
          رمز عبور را فراموش کرده‌اید؟
        </Link>
      </div>

      {errors.general && (
        <div className="rounded-lg bg-danger/10 text-danger text-sm px-3 py-2">
          {errors.general}
        </div>
      )}

      <Button
        type="submit"
        fullWidth
        size="lg"
        loading={loading}
        className="mt-2 bg-zing-300 text-ink-900 hover:bg-zing-400 shadow-zing font-bold"
      >
        ورود
        <ArrowLeft className="size-4" />
      </Button>
    </form>
  );
}
