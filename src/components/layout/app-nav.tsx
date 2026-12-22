"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import { getInternalPath } from "next-i18next";
import { useT } from "next-i18next/client";
import { localizePath, routes } from "@/config/routes";
import { defaultLanguage, i18nConfig, isLanguage } from "@/i18n/config";

const links = [
  { path: routes.dashboard, label: "nav.overview" },
  { path: routes.tasks, label: "nav.tasks" },
  { path: routes.home, label: "nav.backToSite" },
] as const;

export function AppNav({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useT("dashboard");

  return (
    <nav aria-label={t("nav.label")}>
      {/* usePathname suspends on pages whose params are unknown at build time. */}
      <Suspense>
        <AppNavLinks onNavigate={onNavigate} />
      </Suspense>
    </nav>
  );
}

function AppNavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const { t, i18n } = useT("dashboard");
  const { path: currentPath } = getInternalPath(usePathname(), i18nConfig);
  const lng = isLanguage(i18n.language) ? i18n.language : defaultLanguage;

  return (
    <List>
      {links.map(({ path, label }) => (
        <ListItem key={path} disablePadding>
          <ListItemButton
            href={localizePath(path, lng)}
            selected={path === currentPath}
            aria-current={path === currentPath ? "page" : undefined}
            onClick={onNavigate}
          >
            <ListItemText primary={t(label)} />
          </ListItemButton>
        </ListItem>
      ))}
    </List>
  );
}
