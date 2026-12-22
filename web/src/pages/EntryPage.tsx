import { ChevronRight, MonitorPlay, MonitorUp } from "lucide-react";
import { Navigate, useNavigate } from "react-router-dom";
import { authAPI } from "@/api/auth";
import { AndroidDownloadLink } from "@/components/common/AndroidDownloadLink";
import { BrandMark } from "@/components/common/BrandMark";
import { UserMenu } from "@/components/shell/UserMenu";
import { useAuth } from "@/contexts/AuthContext";
import { useWebsite } from "@/contexts/WebsiteContext";
import { usePageTitle } from "@/hooks/usePageTitle";
import { paths, receiveRoute, sendRoute } from "@/router/routes";
import { getEntryMode, setEntryMode } from "@/utils/entryMode";
import { rememberLoginNext } from "@/utils/login";

export default function EntryPage() {
  usePageTitle();
  const config = useWebsite();
  const { user } = useAuth();
  const navigate = useNavigate();

  const savedMode = getEntryMode();
  if (savedMode === "send") {
    return <Navigate to={paths.send} replace />;
  }
  if (savedMode === "receive") {
    return <Navigate to={paths.receive} replace />;
  }

  const chooseSend = () => {
    setEntryMode("send");
    void navigate(paths.send);
  };

  const chooseReceive = () => {
    setEntryMode("receive");
    if (config.auth_enabled && !user) {
      rememberLoginNext(paths.receive);
      window.location.assign(authAPI.oidcLoginUrl(paths.receive));
      return;
    }
    void navigate(paths.receive);
  };

  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-background p-6">
      <div className="absolute top-3 right-6 sm:right-6">
        <UserMenu showLogin loginNext={paths.entry} />
      </div>
      <div className="w-full max-w-[420px] space-y-8">
        <div className="flex flex-col items-center text-center">
          <BrandMark className="size-12" />
          <h1 className="mt-4 text-[26px] leading-tight font-semibold tracking-[-0.025em] text-foreground">
            欢迎使用慧云快投
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            选择这台设备的用途，下次打开将自动进入
          </p>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={chooseSend}
            onPointerEnter={() => void sendRoute.preload().catch(() => {})}
            onFocus={() => void sendRoute.preload().catch(() => {})}
            className="entry-choice group"
          >
            <div className="flex min-w-0 items-center gap-4">
              <MonitorUp className="size-[22px] shrink-0 text-muted transition-colors group-hover:text-foreground" />
              <div className="min-w-0">
                <div className="text-[15px] font-semibold tracking-[-0.01em]">
                  发起投屏
                </div>
                <div className="mt-1 text-[13px] text-muted">
                  输入投屏码，共享屏幕或摄像头
                </div>
              </div>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
          </button>

          <button
            type="button"
            onClick={chooseReceive}
            onPointerEnter={() => void receiveRoute.preload().catch(() => {})}
            onFocus={() => void receiveRoute.preload().catch(() => {})}
            className="entry-choice group"
          >
            <div className="flex min-w-0 items-center gap-4">
              <MonitorPlay className="size-[22px] shrink-0 text-muted transition-colors group-hover:text-foreground" />
              <div className="min-w-0">
                <div className="text-[15px] font-semibold tracking-[-0.01em]">
                  接收投屏
                </div>
                <div className="mt-1 text-[13px] text-muted">
                  生成投屏码，接收其他设备画面
                </div>
              </div>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>

        <AndroidDownloadLink />
      </div>
    </main>
  );
}
