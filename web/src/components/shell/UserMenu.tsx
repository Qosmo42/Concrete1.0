import { ChevronDown, LogIn, LogOut, Shield } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { authAPI } from "@/api/auth";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useWebsite } from "@/contexts/WebsiteContext";
import { adminStatusRoute, paths } from "@/router/routes";
import { clearEntryMode } from "@/utils/entryMode";
import { rememberLoginNext } from "@/utils/login";

interface UserMenuProps {
  showLogin?: boolean;
  loginNext?: string;
}

export function UserMenu({ showLogin = false, loginNext = paths.entry }: UserMenuProps) {
  const config = useWebsite();
  const { user, signOut } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const isOnAdmin = pathname.startsWith(paths.admin);

  const preloadAdmin = () => {
    void adminStatusRoute.preload().catch(() => {});
  };

  const handleOpenAdmin = () => {
    void navigate(paths.adminStatus);
  };

  const handleLogin = () => {
    rememberLoginNext(loginNext);
    window.location.assign(authAPI.oidcLoginUrl(loginNext));
  };

  const handleSignOut = async () => {
    clearEntryMode();
    await signOut();
    void navigate(paths.entry, { replace: true });
  };

  if (!config.auth_enabled) {
    if (isOnAdmin) return null;
    return (
      <button
        type="button"
        onClick={handleOpenAdmin}
        onPointerEnter={preloadAdmin}
        onFocus={preloadAdmin}
        className="nav-switch cursor-pointer"
      >
        <Shield className="size-3.5" />
        <span>管理后台</span>
      </button>
    );
  }

  if (!user) {
    if (!showLogin) return null;
    return (
      <button
        type="button"
        onClick={handleLogin}
        className="nav-switch cursor-pointer text-foreground"
      >
        <LogIn className="size-3.5" />
        <span>登录</span>
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="nav-switch cursor-pointer text-foreground">
          <span className="max-w-[120px] truncate">{user.display_name}</span>
          <ChevronDown className="size-3.5 text-muted" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <div className="px-2.5 py-2">
          <div className="truncate text-[13px] font-medium">{user.display_name}</div>
          {user.username && user.username !== user.display_name && (
            <div className="truncate text-xs text-muted">{user.username}</div>
          )}
        </div>
        <DropdownMenuSeparator />
        {user.is_admin && !isOnAdmin && (
          <DropdownMenuItem
            onPointerEnter={preloadAdmin}
            onFocus={preloadAdmin}
            onSelect={handleOpenAdmin}
          >
            <Shield className="size-3.5" />
            管理后台
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          className="text-danger data-[highlighted]:bg-danger-soft data-[highlighted]:text-danger"
          onSelect={() => {
            void handleSignOut();
          }}
        >
          <LogOut className="size-3.5" />
          退出登录
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
