"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  Video,
  Users,
  Briefcase,
  Image as ImageIcon,
  Settings,
  Inbox,
  LogOut,
  ExternalLink,
  Menu,
  X,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/articles", label: "Articles & News", icon: FileText },
  { href: "/admin/videos", label: "Insight Videos", icon: Video },
  { href: "/admin/lawyers", label: "Our People", icon: Users },
  { href: "/admin/practice-areas", label: "Practice Areas", icon: Briefcase },
  { href: "/admin/media", label: "Media Library", icon: ImageIcon },
  { href: "/admin/inquiries", label: "Enquiries", icon: Inbox },
  { href: "/admin/settings", label: "Website Settings", icon: Settings },
];

export function AdminShell({ adminName, adminEmail, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/admin/logout", { method: "POST" }).catch(() => undefined);
    router.push("/admin/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#001C48] flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <div className="lg:hidden bg-[#001C48] text-white px-4 h-16 flex items-center justify-between sticky top-0 z-30">
        <div>
          <span className="font-serif tracking-[0.2em] uppercase text-base">
            Crescent &amp; Co.
          </span>
          <span className="ml-2 text-[10px] uppercase tracking-widest text-[#9AF4EE]">
            Admin
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen((p) => !p)}
          aria-label="Toggle admin menu"
          className="p-2 text-white"
        >
          {sidebarOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? "fixed inset-y-0 left-0 z-40 flex" : "hidden"
        } lg:flex lg:w-64 lg:shrink-0 flex-col bg-[#001C48] text-white`}
      >
        <div className="px-6 py-6 border-b border-white/10">
          <p className="font-serif text-lg tracking-[0.2em] uppercase">
            Crescent &amp; Co.
          </p>
          <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-[#18D2D8]">
            Administrator Portal
          </p>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#00337A] text-[#9AF4EE] border-l-2 border-[#18D2D8]"
                    : "text-white/80 hover:bg-white/5 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <p className="text-xs font-semibold text-white truncate">{adminName}</p>
            <p className="text-[11px] text-white/60 truncate">{adminEmail}</p>
          </div>
          <Link
            href="/"
            target="_blank"
            className="w-full px-3 py-2 bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-between"
          >
            <span>View Public Website</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#9AF4EE]" />
          </Link>
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="w-full px-3 py-2 border border-white/20 hover:bg-white/10 text-xs font-semibold text-white flex items-center justify-between cursor-pointer"
          >
            <span>{loggingOut ? "Signing out..." : "Sign Out"}</span>
            <LogOut className="w-3.5 h-3.5 text-[#18D2D8]" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8">{children}</div>
      </div>
    </div>
  );
}
