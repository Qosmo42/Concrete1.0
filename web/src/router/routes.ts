import { lazy, type ComponentType, type LazyExoticComponent } from "react";

interface PageRoute {
  path: string;
  title: string;
  page: LazyExoticComponent<ComponentType>;
  preload: () => Promise<unknown>;
  protected?: boolean;
}

export const paths = {
  entry: "/",
  send: "/send",
  receive: "/receive",
  admin: "/admin",
  adminStatus: "/admin/status",
  adminAppLogs: "/admin/app-logs",
  adminAuditLogs: "/admin/audit-logs",
  adminAndroid: "/admin/android",
  authError: "/auth/error",
} as const;

function defineRoute(
  definition: Omit<PageRoute, "page" | "preload"> & {
    load: () => Promise<{ default: ComponentType }>;
  },
): PageRoute {
  const { load, ...rest } = definition;
  return { ...rest, page: lazy(load), preload: load };
}

export const entryRoute = defineRoute({
  path: paths.entry,
  title: "",
  load: () => import("@/pages/EntryPage"),
});

export const authErrorRoute = defineRoute({
  path: paths.authError,
  title: "登录未完成",
  load: () => import("@/pages/AuthErrorPage"),
});

export const sendRoute = defineRoute({
  path: paths.send,
  title: "发起投屏",
  load: () => import("@/pages/SendPage"),
});

export const receiveRoute = defineRoute({
  path: paths.receive,
  title: "接收投屏",
  protected: true,
  load: () => import("@/pages/ReceivePage"),
});

export const adminStatusRoute = defineRoute({
  path: paths.adminStatus,
  title: "系统状态",
  protected: true,
  load: () => import("@/pages/admin/SystemStatusPage"),
});

export const adminAppLogsRoute = defineRoute({
  path: paths.adminAppLogs,
  title: "应用日志",
  protected: true,
  load: () => import("@/pages/admin/AppLogsPage"),
});

export const adminAuditLogsRoute = defineRoute({
  path: paths.adminAuditLogs,
  title: "审计日志",
  protected: true,
  load: () => import("@/pages/admin/AuditLogsPage"),
});

export const adminAndroidRoute = defineRoute({
  path: paths.adminAndroid,
  title: "客户端更新",
  protected: true,
  load: () => import("@/pages/admin/AndroidUpdatePage"),
});

const shellRoutes: PageRoute[] = [
  sendRoute,
  receiveRoute,
  adminStatusRoute,
  adminAppLogsRoute,
  adminAuditLogsRoute,
  adminAndroidRoute,
];

export function shellRouteAt(pathname: string): PageRoute | undefined {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return shellRoutes.find((route) => route.path === normalized);
}
