import { useEffect } from "react";
import { Outlet } from "react-router-dom";
import { authAPI } from "@/api/auth";
import { Spinner } from "@/components/common/Spinner";
import { useAuth } from "@/contexts/AuthContext";
import { useWebsite } from "@/contexts/WebsiteContext";
import { clearLoginNext, rememberLoginNext } from "@/utils/login";

// 接收端登录守卫：未登录时直接发起统一身份认证跳转
export function ReceiverGuard() {
  const config = useWebsite();
  const { user } = useAuth();
  const needsAuth = config.auth_enabled && !user;

  useEffect(() => {
    if (!needsAuth) {
      clearLoginNext();
      return;
    }
    const base = config.base_path || "";
    const current = window.location.pathname + window.location.search;
    const next =
      base && current.startsWith(base)
        ? current.slice(base.length) || "/receive"
        : current || "/receive";
    rememberLoginNext(next);
    window.location.assign(authAPI.oidcLoginUrl(next));
  }, [config.base_path, needsAuth]);

  if (needsAuth) {
    return <Spinner label="正在跳转登录…" />;
  }

  return <Outlet />;
}
