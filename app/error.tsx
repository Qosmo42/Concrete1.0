// app/error.tsx
"use client";

import * as React from "react";
import { AlertTriangle, RefreshCw, Home } from "lucide-react";
import Link from "next/link";
import { Button } from "@/app/components/ui/button";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="min-h-screen grid place-items-center bg-ink-50 p-4">
      <div className="text-center max-w-md">
        <div className="mx-auto size-20 rounded-full bg-danger/10 text-danger grid place-items-center mb-6">
          <AlertTriangle className="size-10" />
        </div>

        <h1 className="text-2xl font-extrabold text-ink-900 mb-2">
          مشکلی پیش آمد
        </h1>
        <p className="text-ink-500 mb-8 leading-relaxed">
          متأسفانه در پردازش درخواست شما خطایی رخ داد. لطفاً دوباره تلاش کنید.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Button
            onClick={reset}
            size="lg"
            className="bg-zing-300 text-ink-900 hover:bg-zing-400 shadow-zing"
          >
            <RefreshCw className="size-4" />
            تلاش مجدد
          </Button>
          <Link href="/">
            <Button size="lg" variant="outline">
              <Home className="size-4" />
              صفحه اصلی
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}