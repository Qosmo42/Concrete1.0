import { ArrowLeftRight } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { authAPI } from "@/api/auth";
import { BrandMark } from "@/components/common/BrandMark";
import { UserMenu } from "@/components/shell/UserMenu";
import { useAuth } from "@/contexts/AuthContext";
import { useWebsite } from "@/contexts/WebsiteContext";
import { entryRoute, paths, receiveRoute, sendRoute } from "@/router/routes";
import { clearEntryMode, setEntryMode } from "@/utils/entryMode";
import { rememberLoginNext } from "@/utils/login";

export function TopBar() {
  const config = useWebsite();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const isAdmin = pathname.startsWith(paths.admin);
  const isReceive = pathname.startsWith(paths.receive);
  const modeLabel = isAdmin ? "管理后台" : isReceive ? "接收投屏" : "发起投屏";
  const switchLabel = isReceive ? "切换到发起端" : "切换到接收端";

  const preloadOpposite = () => {
    void (isReceive ? sendRoute : receiveRoute).preload().catch(() => {});
  };

  const handleGoHome = () => {
    clearEntryMode();
    void navigate(paths.entry);
  };

  const handleSwitchMode = () => {
    if (isReceive) {
      setEntryMode("send");
      void navigate(paths.send);
      return;
    }
    setEntryMode("receive");
    if (config.auth_enabled && !user) {
      rememberLoginNext(paths.receive);
      window.location.assign(authAPI.oidcLoginUrl(paths.receive));
      return;
    }
    void navigate(paths.receive);
  };

  return (
    <header className="app-topbar">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={handleGoHome}
          onPointerEnter={() => void entryRoute.preload().catch(() => {})}
          onFocus={() => void entryRoute.preload().catch(() => {})}
          title="返回首页"
          className="-ml-1.5 inline-flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 transition-colors hover:bg-default"
        >
          <BrandMark className="size-7" />
          <span className="truncate text-[15px] font-semibold tracking-tight text-foreground">
            慧云快投
          </span>
        </button>
        <span className="text-border" aria-hidden="true">
          /
        </span>
        <span className="truncate text-[13px] text-muted">{modeLabel}</span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {!isAdmin && (
          <button
            type="button"
            onClick={handleSwitchMode}
            onPointerEnter={preloadOpposite}
            onFocus={preloadOpposite}
            className="nav-switch cursor-pointer"
          >
            <ArrowLeftRight className="size-3.5" />
            <span>{switchLabel}</span>
          </button>
        )}

        <UserMenu />
      </div>
    </header>
  );
}
