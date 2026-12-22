import { Suspense } from "react";
import { Activity, FileText, ShieldCheck, Smartphone } from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";
import { Spinner } from "@/components/common/Spinner";
import {
  adminAndroidRoute,
  adminAppLogsRoute,
  adminAuditLogsRoute,
  adminStatusRoute,
  paths,
} from "@/router/routes";
import { cn } from "@/utils/cn";

const NAV_ITEMS = [
  {
    to: paths.adminStatus,
    label: "系统状态",
    icon: Activity,
    preload: adminStatusRoute.preload,
  },
  {
    to: paths.adminAppLogs,
    label: "应用日志",
    icon: FileText,
    preload: adminAppLogsRoute.preload,
  },
  {
    to: paths.adminAuditLogs,
    label: "审计日志",
    icon: ShieldCheck,
    preload: adminAuditLogsRoute.preload,
  },
  {
    to: paths.adminAndroid,
    label: "客户端更新",
    icon: Smartphone,
    preload: adminAndroidRoute.preload,
  },
] as const;

export function AdminLayout() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-6 sm:px-6">
      <nav
        aria-label="管理模块"
        className="inline-flex rounded-[10px] border border-separator bg-surface-secondary p-1"
      >
        {NAV_ITEMS.map(({ to, label, icon: Icon, preload }) => (
          <NavLink
            key={to}
            to={to}
            onPointerEnter={() => void preload().catch(() => {})}
            onFocus={() => void preload().catch(() => {})}
            className={({ isActive }) =>
              cn(
                "inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-[13px] font-medium transition-colors",
                isActive
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted hover:text-foreground",
              )
            }
          >
            <Icon className="size-3.5" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <Suspense fallback={<Spinner />}>
        <Outlet />
      </Suspense>
    </div>
  );
}
