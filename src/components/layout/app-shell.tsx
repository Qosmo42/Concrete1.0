"use client";

import type { ReactNode } from "react";
import MenuIcon from "@mui/icons-material/Menu";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import { useT } from "next-i18next/client";
import { AppNav } from "@/components/layout/app-nav";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { siteConfig } from "@/config/site";
import { useUiStore } from "@/providers/ui-store-provider";

/** Fixed sidebar on large screens, drawer on small ones. */
export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useT("dashboard");
  const isSidebarOpen = useUiStore((state) => state.isSidebarOpen);
  const openSidebar = useUiStore((state) => state.openSidebar);
  const closeSidebar = useUiStore((state) => state.closeSidebar);

  return (
    <>
      <header className="flex items-center gap-2 border-b border-divider px-4 py-2">
        <IconButton
          color="inherit"
          className="md:hidden"
          aria-label={t("nav.open")}
          aria-haspopup="dialog"
          onClick={openSidebar}
        >
          <MenuIcon />
        </IconButton>
        <span className="mr-auto font-semibold">{siteConfig.name}</span>
        <LanguageSwitcher />
        <ThemeToggle />
      </header>

      <div className="flex flex-1">
        <div className="hidden w-60 shrink-0 border-r border-divider md:block">
          <AppNav />
        </div>
        <Drawer open={isSidebarOpen} onClose={closeSidebar}>
          <div className="w-60">
            <AppNav onNavigate={closeSidebar} />
          </div>
        </Drawer>
        <main id="main" className="min-w-0 flex-1 p-6">
          {children}
        </main>
      </div>
    </>
  );
}
