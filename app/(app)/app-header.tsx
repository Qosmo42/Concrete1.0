// app/(app)/app-header.tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  LogOut,
  User as UserIcon,
  KeyRound,
  ShieldCheck,
  ChevronDown,
  LayoutDashboard,
  Users,
  Wrench,
  MessageCircle,
} from "lucide-react";

import { Avatar } from "@/app/components/ui/avatar";
import {
  Dropdown,
  DropdownTrigger,
  DropdownContent,
  DropdownItem,
  DropdownSeparator,
} from "@/app/components/ui/dropdown";
import type { UserResponse } from "@/app/types/auth";
import { clearAuthCookies } from "../actions/auth-actions";

const nav = [
  { href: "/dashboard", label: "پنل", icon: LayoutDashboard },
  { href: "/dashboard/building", label: "ساختمان", icon: Users },
  { href: "/services", label: "خدمات", icon: Wrench },
  { href: "/messages", label: "پیام‌ها", icon: MessageCircle },
  { href: "/profile", label: "پروفایل", icon: UserIcon },
];

interface AppHeaderProps {
  initialUser: UserResponse;
}

export function AppHeader({ initialUser }: AppHeaderProps) {
  const pathname = usePathname();

  const user = initialUser;
  const isManager = user?.role === "Manager";

  const handleLogOut = async () => {
    await clearAuthCookies();
  };

  return (
    <header className="sticky top-0 z-50 bg-ink-50 border-b border-ink-200 shadow-sm">
      <div className="max-w-6xl mx-auto h-16 px-4 flex items-center justify-between gap-4">
        {/* Logo */}
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 shrink-0"
        >
          <span className="size-9 rounded-lg bg-brand-600 text-white grid place-items-center ring-2 ring-zing-300">
            <Home className="size-5" />
          </span>
          <span className="font-display font-extrabold text-lg text-ink-900 hidden sm:block">
            کوی یار
          </span>
        </Link>

        {/* Nav */}
        <nav className="hidden md:flex items-center gap-1">
          {nav.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded-md transition-colors ${
                  active
                    ? "bg-zing-200 text-ink-900 font-semibold ring-1 ring-zing-400/40"
                    : "text-ink-600 hover:bg-zing-50 hover:text-ink-900"
                }`}
              >
                <item.icon className="size-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* User dropdown */}
        <Dropdown>
          <DropdownTrigger className="flex items-center gap-2 rounded-md hover:bg-ink-100 px-2 py-1.5 transition-colors">
            <Avatar name={user?.username} phone={user?.phone} size="sm" />
            <div className="hidden sm:flex flex-col items-start text-xs leading-tight">
              <span className="font-semibold text-ink-900">
                {user?.username || user?.phone}
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  isManager
                    ? "bg-accent-100 text-accent-800"
                    : "bg-zing-200 text-ink-900"
                }`}
              >
                {isManager ? "مدیر" : "ساکن"}
              </span>
            </div>
            <ChevronDown className="size-4 text-ink-500" />
          </DropdownTrigger>

          <DropdownContent align="end" className="min-w-56">
            <div className="px-3 py-3 border-b border-ink-200">
              <p className="text-sm font-semibold text-ink-900 truncate">
                {user?.username || user?.phone}
              </p>
              <p className="text-xs text-ink-500 mt-0.5">{user?.phone}</p>
            </div>

            <div className="py-1">
              <DropdownItem
                onClick={() => (window.location.href = "/dashboard")}
              >
                <LayoutDashboard className="size-4 text-ink-500" />
                پنل کاربری
              </DropdownItem>
              <DropdownItem onClick={() => (window.location.href = "/profile")}>
                <UserIcon className="size-4 text-ink-500" />
                پروفایل من
              </DropdownItem>
              <DropdownItem onClick={() => (window.location.href = "/verify")}>
                <ShieldCheck className="size-4 text-ink-500" />
                احراز هویت
              </DropdownItem>
              <DropdownItem
                onClick={() => (window.location.href = "/reset-password")}
              >
                <KeyRound className="size-4 text-ink-500" />
                تغییر رمز عبور
              </DropdownItem>
            </div>

            <DropdownSeparator />

            <DropdownItem
              onClick={handleLogOut}
              className="text-danger hover:bg-danger/10"
            >
              <LogOut className="size-4" />
              خروج از حساب
            </DropdownItem>
          </DropdownContent>
        </Dropdown>
      </div>
    </header>
  );
}
