// app/components/building/verify-building-button.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Loader2 } from "lucide-react";
import { Button } from "@/app/components/ui/button";

export function VerifyBuildingButton({ id }: { id: number }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  async function handleVerify() {
    setLoading(true);
    setResult(null);

    try {
      const res = await fetch(`/api/v1/building/verify/${id}`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const msg =
          data?.error ||
          data?.detail ||
          data?.message ||
          "خطا در ارسال درخواست تأیید";
        setResult({ type: "error", message: msg });
        return;
      }

      setResult({
        type: "success",
        message:
          "درخواست تأیید ثبت شد. نتیجه بررسی کد پستی به‌زودی در اعلان‌های شما نمایش داده می‌شود.",
      });

      // چون پردازش async است، صفحه رو رفرش می‌کنیم تا اگر فوری تأیید شد دیده بشه
      router.refresh();
    } catch {
      setResult({ type: "error", message: "خطا در ارتباط با سرور" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <Button
        variant="accent"
        size="sm"
        onClick={handleVerify}
        disabled={loading}
        className="!text-ink-900 font-bold"
      >
        {loading ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            در حال ارسال...
          </>
        ) : (
          <>
            <ShieldCheck className="size-4" />
            درخواست تأیید کد پستی
          </>
        )}
      </Button>

      {result && (
        <p
          className={`text-xs max-w-xs text-right leading-relaxed ${
            result.type === "success" ? "text-brand-700" : "text-red-600"
          }`}
        >
          {result.message}
        </p>
      )}
    </div>
  );
}
