import { useEffect } from "react";
import { ShieldAlert } from "lucide-react";
import { Outlet, useNavigate } from "react-router-dom";
import { authAPI } from "@/api/auth";
import { Spinner } from "@/components/common/Spinner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useWebsite } from "@/contexts/WebsiteContext";
import { paths } from "@/router/routes";
import { clearEntryMode } from "@/utils/entryMode";
import { clearLoginNext, rememberLoginNext } from "@/utils/login";

// 管理后台守卫：未登录跳转 OIDC，非管理员展示无权限提示
export function AdminGuard() {
  const config = useWebsite();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const needsAuth = config.auth_enabled && !user;
  const forbidden = config.auth_enabled && Boolean(user) && !user?.is_admin;

  useEffect(() => {
    if (!needsAuth) {
      clearLoginNext();
      return;
    }
    const base = config.base_path || "";
    const current = window.location.pathname + window.location.search;
    const next =
      base && current.startsWith(base)
        ? current.slice(base.length) || paths.admin
        : current || paths.admin;
    rememberLoginNext(next);
    window.location.assign(authAPI.oidcLoginUrl(next));
  }, [config.base_path, needsAuth]);

  if (needsAuth) {
    return <Spinner label="正在跳转登录…" />;
  }

  if (forbidden) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="surface-card w-full max-w-md space-y-4 p-6 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-danger-soft text-danger">
            <ShieldAlert className="size-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">无权访问管理后台</h2>
            <p className="text-sm text-muted">
              当前账号（{user?.username || user?.display_name}）未配置管理员角色。
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <Button
              variant="secondary"
              onClick={() => {
                clearEntryMode();
                void navigate(paths.entry, { replace: true });
              }}
            >
              返回首页
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                clearEntryMode();
                void signOut().then(() => navigate(paths.entry, { replace: true }));
              }}
            >
              退出登录
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <Outlet />;
}
