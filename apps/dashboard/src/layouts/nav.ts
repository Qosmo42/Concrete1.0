/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import {
  BarChart3,
  Code2,
  Inbox,
  LayoutDashboard,
  Lock,
  Palette,
  Plug,
  ScrollText,
  Settings,
  Shield,
  SlidersHorizontal,
  Ticket,
  User,
  UserCog,
  Users,
  UsersRound,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "../auth/permissions";
import { allows } from "../auth/permissions";

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  /** Any of these permissions shows the item. Omit for everyone. */
  permission?: Permission | readonly Permission[];
  /** Match the path exactly (used for "/"). */
  end?: boolean;
}
export interface NavSection {
  title: string;
  items: NavItem[];
}

/** The single source of truth for sidebar entries and breadcrumbs. Add new pages here. */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Workspace",
    items: [
      { label: "Overview", to: "/", icon: LayoutDashboard, end: true },
      { label: "Inbox", to: "/inbox", icon: Inbox, permission: "tickets.read" },
      { label: "Threads", to: "/tickets", icon: Ticket, permission: "tickets.read" },
      { label: "Customers", to: "/customers", icon: Users, permission: "customers.read" },
    ],
  },
  {
    title: "Management",
    items: [
      { label: "Staff", to: "/staff", icon: UserCog, permission: "staff.read" },
      { label: "Teams", to: "/teams", icon: UsersRound, permission: "staff.read" },
      { label: "Roles", to: "/roles", icon: Shield, permission: "staff.read" },
    ],
  },
  {
    title: "Analytics",
    items: [
      { label: "Analytics", to: "/analytics", icon: BarChart3, permission: "analytics.read" },
      { label: "Activity logs", to: "/activity", icon: ScrollText, permission: "audit.read" },
    ],
  },
  {
    title: "Configuration",
    items: [
      {
        label: "General settings",
        to: "/settings/general",
        icon: Settings,
        permission: "settings.manage",
      },
      {
        label: "Discord integration",
        to: "/settings/discord",
        icon: Plug,
        permission: "integrations.manage",
      },
      {
        label: "API management",
        to: "/settings/api",
        icon: Code2,
        permission: "integrations.manage",
      },
      {
        label: "Webhooks",
        to: "/settings/webhooks",
        icon: Webhook,
        permission: "integrations.manage",
      },
      {
        label: "Customization",
        to: "/settings/customization",
        icon: Palette,
        permission: "settings.manage",
      },
    ],
  },
  {
    title: "Account",
    items: [
      { label: "Profile", to: "/account/profile", icon: User },
      { label: "Security", to: "/account/security", icon: Lock },
      { label: "Preferences", to: "/account/preferences", icon: SlidersHorizontal },
    ],
  },
];

export function visibleSections(granted: readonly string[]): NavSection[] {
  return NAV_SECTIONS.map((s) => ({
    ...s,
    items: s.items.filter((i) => allows(granted, i.permission)),
  })).filter((s) => s.items.length > 0);
}

export interface Crumb {
  label: string;
  to?: string;
}

/** Breadcrumbs for a pathname, derived from the nav table. Unknown trailing segments (ids) read "Details". */
export function breadcrumbsFor(pathname: string): Crumb[] {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/") return [{ label: "Overview" }];
  const all = NAV_SECTIONS.flatMap((s) => s.items.map((i) => ({ item: i, section: s.title })));
  const exact = all.find((x) => x.item.to === clean);
  if (exact) {
    const nested = exact.item.to.split("/").length > 2;
    return nested
      ? [{ label: exact.section }, { label: exact.item.label }]
      : [{ label: exact.item.label }];
  }
  const parent = all
    .filter((x) => x.item.to !== "/" && clean.startsWith(`${x.item.to}/`))
    .sort((a, b) => b.item.to.length - a.item.to.length)[0];
  if (parent) return [{ label: parent.item.label, to: parent.item.to }, { label: "Details" }];
  return [{ label: "Page" }];
}
