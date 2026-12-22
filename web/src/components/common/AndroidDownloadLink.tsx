import { Download } from "lucide-react";
import { apiUrl } from "@/api/client";
import { useWebsite } from "@/contexts/WebsiteContext";
import { cn } from "@/utils/cn";

function isAndroidUserAgent(): boolean {
  return typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);
}

interface AndroidDownloadLinkProps {
  className?: string;
}

// 仅在 Android 浏览器且服务端已发布安装包时展示极简下载按钮
export function AndroidDownloadLink({ className }: AndroidDownloadLinkProps) {
  const { android_available } = useWebsite();
  if (!android_available || !isAndroidUserAgent()) return null;

  return (
    <div className={cn("flex justify-center", className)}>
      <a
        href={apiUrl("/api/app/android/download")}
        download
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-4 py-2 text-[13px] font-medium text-muted transition-colors hover:border-foreground/20 hover:text-foreground"
      >
        <Download className="size-3.5" />
        <span>下载 Android 客户端</span>
      </a>
    </div>
  );
}
