// app/(auth)/verify/verify-form.tsx
"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
} from "lucide-react";

import { AuthShell } from "@/app/components/auth/auth-shell";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { FormField } from "@/app/components/ui/form-field";
import { authApi } from "@/app/lib/auth";
import { ApiError } from "@/app/lib/api";

type Phase = "form" | "success" | "failed";

interface Props {
  access: string;
}

export function VerifyForm({ access }: Props) {
  const router = useRouter();
  const [nationCode, setNationCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [phase, setPhase] = React.useState<Phase>("form");

  const submit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!/^\d{10}$/.test(nationCode)) {
      setError("کد ملی باید ۱۰ رقم باشد");
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.userVerify({ nation_code: nationCode }, access);
      const isSuccess = res.is_verify_phone_and_nation_code;

      setPhase(isSuccess ? "success" : "failed");
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("خطای شبکه. لطفاً دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  };

  if (phase === "success") {
    return (
      <AuthShell
        title="احراز هویت موفق"
        description="شماره موبایل و کد ملی شما با موفقیت تأیید شد"
        badge={
          <span className="size-16 rounded-full bg-zing-200 text-brand-800 grid place-items-center ring-1 ring-zing-400/50">
            <CheckCircle2 className="size-8" />
          </span>
        }
      >
        <div className="text-center space-y-4 py-2">
          <p className="text-sm text-ink-500 leading-relaxed">
            حالا می‌تونی از تمام امکانات کوی یار استفاده کنی و به همسایه‌های
            تأییدشده بپیوندی.
          </p>
          <Button
            fullWidth
            size="lg"
            onClick={() => router.push("/dashboard")}
            className="bg-zing-300 text-ink-900 hover:bg-zing-400 shadow-zing font-bold"
          >
            رفتن به پنل کاربری
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (phase === "failed") {
    return (
      <AuthShell
        title="تطبیق ناموفق"
        description="کد ملی وارد شده با شماره موبایل شما تطبیق نداشت"
        badge={
          <span className="size-16 rounded-full bg-danger/10 text-danger grid place-items-center">
            <ShieldAlert className="size-8" />
          </span>
        }
      >
        <div className="text-center space-y-4 py-2">
          <p className="text-sm text-ink-500 leading-relaxed">
            لطفاً از صحت کد ملی و شماره موبایل خود اطمینان حاصل کنید و دوباره
            تلاش کنید.
          </p>
          <Button
            variant="outline"
            fullWidth
            size="lg"
            onClick={() => {
              setPhase("form");
              setNationCode("");
            }}
          >
            تلاش مجدد
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="احراز هویت"
      description="کد ملیت رو وارد کن تا با شماره موبایلت در سامانه شاهکار تطبیق داده بشه"
      badge={
        <span className="size-16 rounded-full bg-zing-200 text-brand-800 grid place-items-center ring-1 ring-zing-400/50">
          <ShieldCheck className="size-8" />
        </span>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <FormField label="کد ملی" required>
          <Input
            type="text"
            inputMode="numeric"
            placeholder="۱۰ رقم"
            value={nationCode}
            onChange={(e) =>
              setNationCode(e.target.value.replace(/\D/g, "").slice(0, 10))
            }
            icon={<CreditCard className="size-4" />}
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
          تأیید هویت
        </Button>
      </form>
    </AuthShell>
  );
}
