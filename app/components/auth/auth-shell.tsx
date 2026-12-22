// app/components/auth/auth-shell.tsx
import Link from "next/link";
import { Home } from "lucide-react";
import { AuthIllustration } from "./auth-illustration";

interface AuthShellProps {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  badge?: React.ReactNode;
}

export function AuthShell({
  title,
  description,
  children,
  footer,
  badge,
}: AuthShellProps) {
  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-ink-50">
      {/* ─── پنل فرم ─── */}
      <div className="flex flex-col p-6 sm:p-10 lg:p-12">
        {/* لوگو */}
        <Link href="/" className="inline-flex items-center gap-2 w-fit group">
          <span className="size-10 rounded-lg bg-brand-600 text-white grid place-items-center shadow-md ring-2 ring-zing-300 group-hover:bg-brand-700 transition">
            <Home className="size-5" />
          </span>
          <span className="font-display font-extrabold text-xl text-ink-900">
            کوی یار
          </span>
        </Link>

        {/* محتوا */}
        <div className="flex-1 flex items-center justify-center py-10">
          <div className="w-full max-w-md">
            {badge && <div className="flex justify-center mb-6">{badge}</div>}

            <div className="text-center mb-8">
              <h1 className="text-3xl font-extrabold text-ink-900 mb-2">
                {title}
              </h1>
              <p className="text-ink-500 text-sm leading-relaxed">
                {description}
              </p>
            </div>

            {/* فرم با نوار جیغ بالا */}
            <div className="relative bg-surface rounded-lg border border-ink-200 shadow-sm p-6 sm:p-8 overflow-hidden">
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-zing-300 via-zing-400 to-brand-400" />
              {children}
            </div>

            {footer && (
              <div className="mt-6 text-center text-sm text-ink-500">
                {footer}
              </div>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-ink-400">
          © {new Date().getFullYear()} کوی یار — تمامی حقوق محفوظ است.
        </p>
      </div>

      {/* ─── پنل برند — جیغ ─── */}
      <div className="hidden lg:flex relative overflow-hidden bg-gradient-to-br from-zing-300 via-zing-200 to-brand-200">
        {/* pattern نقطه‌ای */}
        <div
          className="absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              "radial-gradient(circle, #1f2a23 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        />
        {/* حباب‌های blur */}
        <div className="absolute -top-24 -right-24 size-80 rounded-full bg-white/40 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 size-80 rounded-full bg-brand-500/30 blur-3xl" />

        <div className="relative flex flex-col items-center justify-center p-12 text-ink-900 w-full">
          <AuthIllustration />

          <div className="mt-8 text-center max-w-sm">
            <h2 className="text-2xl font-extrabold mb-2 text-brand-900">
              به محله‌ی هوشمند خوش آمدی
            </h2>
            <p className="text-sm text-ink-800/80 leading-relaxed">
              با کوی یار همسایه‌هات رو بشناس، خدمات بگیر، و با هم محله‌ات رو
              بهتر بساز.
            </p>
          </div>

          {/* trust indicators */}
          <div className="mt-8 flex items-center gap-6 text-xs text-ink-800/80">
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-brand-700" />
              احراز هویت امن
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-brand-700" />
              رایگان
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-brand-700" />
              پشتیبانی ۲۴/۷
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
