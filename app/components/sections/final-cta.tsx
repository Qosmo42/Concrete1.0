// app/components/sections/final-cta.tsx
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/app/components/ui/button";

export function FinalCta() {
  return (
    <section className="py-20">
      <div className="max-w-6xl mx-auto px-4">
        <div className="relative overflow-hidden rounded-lg bg-gradient-to-br from-zing-300 via-zing-200 to-brand-200 text-ink-900 p-10 sm:p-16 text-center shadow-lg ring-1 ring-zing-400/40">
          {/* Decorative */}
          <div className="absolute top-0 right-0 size-64 rounded-full bg-white/40 blur-2xl" />
          <div className="absolute bottom-0 left-0 size-64 rounded-full bg-brand-500/20 blur-2xl" />

          <div className="relative">
            <span className="inline-block text-xs font-bold bg-ink-900 text-zing-200 rounded-pill px-3 py-1 mb-4">
              همین حالا شروع کن
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold mb-4 text-brand-900">
              آماده‌ای محله‌ات رو بهتر کنی؟
            </h2>
            <p className="text-lg text-ink-800/80 mb-8 max-w-xl mx-auto">
              همین الان ثبت‌نام کن و به هزاران همسایه‌ای بپیوند که با کوی یار
              محله‌شون رو هوشمندتر کردن.
            </p>
            <Link href="/login">
              <Button
                size="lg"
                className="bg-ink-900 text-zing-200 hover:bg-ink-800 shadow-lg font-bold"
              >
                شروع کن — رایگان
                <ArrowLeft className="size-4" />
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}