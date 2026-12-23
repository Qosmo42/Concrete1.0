"use client";
import { Suspense } from "react";
import Link from "next/link";
import LogoutButton from "@/components/LogoutButton";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingBag,
  Heart,
  Package,
  ClipboardList,
  Store,
  BarChart3,
  ArrowLeft,
} from "lucide-react";

type Role = "buyer" | "vendor" | "admin";

const navigation = {
  buyer: [
    {
      name: "Overview",
      href: "/account",
      icon: LayoutDashboard,
    },
    {
      name: "My Orders",
      href: "/account/orders",
      icon: ShoppingBag,
    },
    {
      name: "Wishlist",
      href: "/account/wishlist",
      icon: Heart,
    },
  ],

  vendor: [
    {
      name: "Dashboard",
      href: "/vendor/dashboard",
      icon: LayoutDashboard,
    },
    {
      name: "My Products",
      href: "/vendor/products",
      icon: Package,
    },
    {
      name: "Incoming Orders",
      href: "/vendor/orders",
      icon: ClipboardList,
    },
  ],

  admin: [
    {
      name: "Overview",
      href: "/admin",
      icon: LayoutDashboard,
    },
    {
      name: "Manage Vendors",
      href: "/admin/vendors",
      icon: Store,
    },
    {
      name: "Reports",
      href: "/admin/reports",
      icon: BarChart3,
    },
  ],
};

export default function DashboardSidebar({
  role,
}: {
  role: Role;
}) {
  return (
    <Suspense
      fallback={
        <aside className="w-full border-r border-slate-200 bg-white p-6 md:w-64">
          <div className="animate-pulse space-y-4">
            <div className="h-8 w-32 rounded bg-slate-200" />
            <div className="h-10 rounded bg-slate-200" />
            <div className="h-10 rounded bg-slate-200" />
            <div className="h-10 rounded bg-slate-200" />
          </div>
        </aside>
      }
    >
      <DashboardSidebarContent role={role} />
    </Suspense>
  );
}

function DashboardSidebarContent({
  role,
}: {
  role: Role;
}) {
  const pathname = usePathname();

  return (
    <aside className="w-full shrink-0 border-b border-slate-200 bg-white p-5 md:w-64 md:border-b-0 md:border-r">
      <Link
        href="/"
        className="text-2xl font-bold text-blue-600"
      >
        CampusMart
      </Link>

      <p className="mt-2 text-sm capitalize text-slate-500">
        {role} Dashboard
      </p>

      <nav
        aria-label={`${role} navigation`}
        className="mt-8 space-y-2"
      >
        {navigation[role].map((item) => {
          const Icon = item.icon;

          const isRoot =
            item.href === "/account" ||
            item.href === "/admin";

          const isActive =
            pathname === item.href ||
            (!isRoot &&
              pathname.startsWith(`${item.href}/`));

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={
                isActive ? "page" : undefined
              }
              className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition ${
                isActive
                  ? "bg-blue-600 text-white"
                  : "text-slate-600 hover:bg-blue-50 hover:text-blue-600"
              }`}
            >
              <Icon size={19} />
              {item.name}
            </Link>
          );
        })}
      </nav>

      <div className="mt-8 border-t border-slate-200 pt-5">
        <Link
          href="/"
          className="flex items-center gap-3 px-4 py-3 text-sm text-slate-600 hover:text-blue-600"
        >
          <ArrowLeft size={18} />
          Back to Marketplace
        </Link>
        <div className="mt-3 border-t border-slate-200 pt-3">
  <LogoutButton />
</div>
      </div>
    </aside>
  );
}