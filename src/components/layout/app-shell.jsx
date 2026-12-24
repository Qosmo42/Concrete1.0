"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Languages, Menu, Monitor, Moon, Sun, X } from "lucide-react";
import { navigation } from "@/config/navigation";
import { usePreferences } from "@/hooks/use-preferences";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/layout/logo";

function Navigation({ collapsed, onNavigate }) {
  const pathname = usePathname();
  const { t } = usePreferences();

  return (
    <nav aria-label={t.navigation} className="grid gap-1">
      {navigation.map(({ href, key, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            aria-label={collapsed ? t[key] : undefined}
            title={collapsed ? t[key] : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
              active
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            } ${collapsed ? "justify-center" : ""}`}
          >
            <Icon size={19} aria-hidden="true" />
            {!collapsed && <span>{t[key]}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export default function AppShell({ children }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { t, language, theme, choose } = usePreferences();

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [drawerOpen]);

  const ThemeIcon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  const nextTheme = theme === "system" ? "light" : theme === "light" ? "dark" : "system";

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <aside
        className={`fixed inset-y-0 start-0 z-30 hidden border-e bg-[var(--sidebar)] transition-[width] md:flex md:flex-col print:hidden ${
          collapsed ? "w-[5.25rem]" : "w-64"
        }`}
      >
        <div className={`flex h-16 items-center border-b px-4 ${collapsed ? "justify-center" : ""}`}>
          <Logo compact={collapsed} />
        </div>
        <div className="flex-1 p-3"><Navigation collapsed={collapsed} /></div>
        <div className="border-t p-3">
          <Button
            variant="outline"
            className="w-full justify-start gap-3"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? t.expandSidebar : t.collapseSidebar}
            title={collapsed ? t.expandSidebar : t.collapseSidebar}
          >
            {collapsed
              ? language === "ar" ? <ChevronLeft size={18} /> : <ChevronRight size={18} />
              : language === "ar" ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            {!collapsed && <span>{t.collapseSidebar}</span>}
          </Button>
        </div>
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden print:hidden">
          <button
            type="button"
            aria-label={t.dismissMenu}
            className="absolute inset-0 bg-slate-950/50"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={t.navigation}
            className="absolute inset-y-0 start-0 flex w-[min(86vw,20rem)] flex-col border-e bg-card shadow-2xl"
          >
            <div className="flex h-16 items-center justify-between border-b px-4">
              <Logo />
              <Button variant="ghost" size="icon" aria-label={t.closeMenu} onClick={() => setDrawerOpen(false)}>
                <X size={20} />
              </Button>
            </div>
            <div className="flex-1 p-3">
              <Navigation collapsed={false} onNavigate={() => setDrawerOpen(false)} />
            </div>
          </aside>
        </div>
      )}

      <div className={`min-h-dvh transition-[margin] print:ms-0 ${collapsed ? "md:ms-[5.25rem]" : "md:ms-64"}`}>
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b bg-card/95 px-3 backdrop-blur sm:px-6 print:hidden">
          <Button
            variant="outline"
            size="icon"
            className="md:hidden"
            aria-label={t.openMenu}
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={20} />
          </Button>
          <div className="ms-auto flex items-center gap-2">
            <Button
              variant="outline"
              aria-label={t.switchLanguage}
              title={t.switchLanguage}
              onClick={() => choose("language", language === "en" ? "ar" : "en")}
            >
              <Languages size={17} />
              <span className="hidden sm:inline">{language === "en" ? "العربية" : "English"}</span>
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label={`${t.switchTheme}: ${t[nextTheme]}`}
              title={`${t.theme}: ${t[nextTheme]}`}
              onClick={() => choose("theme", nextTheme)}
            >
              <ThemeIcon size={18} />
            </Button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[90rem] p-4 sm:p-6 lg:p-8 print:max-w-none print:p-0">{children}</main>
      </div>
    </div>
  );
}
