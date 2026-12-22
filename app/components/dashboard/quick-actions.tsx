// app/components/dashboard/quick-actions.tsx
import Link from "next/link";
import {
  ShieldCheck,
  User,
  KeyRound,
  Users,
  Wrench,
  MessageCircle,
  ChevronLeft,
  type LucideIcon,
} from "lucide-react";

interface Action {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  tone: "brand" | "accent" | "zing" | "danger";
}

const actions: Action[] = [
  {
    href: "/verify",
    label: "احراز هویت",
    description: "کد ملی خود را تأیید کنید",
    icon: ShieldCheck,
    tone: "brand",
  },
  {
    href: "/profile",
    label: "پروفایل من",
    description: "مشاهده و ویرایش اطلاعات",
    icon: User,
    tone: "brand",
  },
  {
    href: "/reset-password",
    label: "تغییر رمز عبور",
    description: "رمز عبور خود را به‌روز کنید",
    icon: KeyRound,
    tone: "accent",
  },
  {
    href: "/dashboard/buildings",
    label: "ساختمان",
    description: "مدیریت ساختمان",
    icon: Users,
    tone: "zing",
  },
  {
    href: "#",
    label: "خدمات",
    description: "به‌زودی...",
    icon: Wrench,
    tone: "zing",
  },
  {
    href: "#",
    label: "پیام‌ها",
    description: "به‌زودی...",
    icon: MessageCircle,
    tone: "zing",
  },
];

const toneClasses = {
  brand:
    "bg-brand-50 text-brand-600 group-hover:bg-brand-500 group-hover:text-white",
  accent:
    "bg-accent-50 text-accent-700 group-hover:bg-accent-500 group-hover:text-ink-900",
  zing: "bg-zing-200 text-brand-800 group-hover:bg-zing-300 group-hover:text-ink-900 group-hover:shadow-zing",
  danger:
    "bg-danger/10 text-danger group-hover:bg-danger group-hover:text-white",
};

export function QuickActions() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {actions.map((a) => (
        <Link
          key={a.label}
          href={a.href}
          className="group bg-surface rounded-lg border border-ink-200 p-4 hover:shadow-md hover:-translate-y-0.5 hover:border-zing-400/60 transition-all flex items-center gap-3"
        >
          <span
            className={`size-11 rounded-lg grid place-items-center shrink-0 transition-all ${toneClasses[a.tone]}`}
          >
            <a.icon className="size-5" />
          </span>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-ink-900 text-sm">{a.label}</p>
            <p className="text-xs text-ink-500 truncate">{a.description}</p>
          </div>
          <ChevronLeft className="size-4 text-ink-400 group-hover:text-zing-600 transition-colors" />
        </Link>
      ))}
    </div>
  );
}
