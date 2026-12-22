// app/not-found.tsx
import Link from "next/link";
import { Home, Search, ArrowRight } from "lucide-react";
import { Button } from "@/app/components/ui/button";

export default function NotFound() {
  return (
    <div className="min-h-screen grid place-items-center bg-ink-50 p-4">
      <div className="text-center max-w-md">
        <div className="relative mb-8">
          <p className="text-[120px] sm:text-[160px] font-extrabold leading-none select-none bg-zing-gradient bg-clip-text text-transparent">
            404
          </p>
          <div className="absolute inset-0 grid place-items-center">
            <div className="size-24 rounded-full bg-brand-500 text-white grid place-items-center shadow-lg ring-4 ring-zing-300">
              <Search className="size-12" />
            </div>
          </div>
        </div>

        <h1 className="text-2xl sm:text-3xl font-extrabold text-ink-900 mb-3">
          صفحه پیدا نشد
        </h1>
        <p className="text-ink-500 mb-8 leading-relaxed">
          به نظر می‌رسه صفحه‌ای که دنبالشی وجود نداره یا جابه‌جا شده.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link href="/">
            <Button size="lg" className="bg-zing-300 text-ink-900 hover:bg-zing-400 shadow-zing">
              <Home className="size-4" />
              صفحه اصلی
            </Button>
          </Link>
          <Link href="/dashboard">
            <Button size="lg" variant="outline">
              پنل کاربری
              <ArrowRight className="size-4" />
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}