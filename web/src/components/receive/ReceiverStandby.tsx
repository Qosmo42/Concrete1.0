import { RefreshCw, WifiOff } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { ReceiverConnectionState } from "@/hooks/useReceiverSession";
import { cn } from "@/utils/cn";
import { formatCastCode } from "@/utils/format";

interface ReceiverStandbyProps {
  wsState: ReceiverConnectionState;
  isOffline: boolean;
  code: string;
  receiverName: string;
  requireApproval: boolean;
  onCopyCode: () => void;
  onRefreshCode: () => void;
  onReconnect: () => void;
  onToggleApproval: (checked: boolean) => void;
  onEditName: () => void;
}

export function ReceiverStandby({
  wsState,
  isOffline,
  code,
  receiverName,
  requireApproval,
  onCopyCode,
  onRefreshCode,
  onReconnect,
  onToggleApproval,
  onEditName,
}: ReceiverStandbyProps) {
  const dotClass =
    wsState === "ready"
      ? "bg-[var(--success)]"
      : wsState === "connecting" && !isOffline
        ? "bg-[var(--warning)]"
        : "bg-[var(--danger)]";

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <section className="surface-card w-full max-w-[680px] overflow-hidden">
        <div className="relative">
          <div
            aria-hidden={isOffline}
            className={cn(
              "flex flex-col items-center justify-between gap-8 px-8 py-10 transition-all duration-200 sm:flex-row sm:px-12 sm:py-12",
              isOffline && "pointer-events-none opacity-35 blur-md select-none",
            )}
          >
            <button
              type="button"
              onClick={onCopyCode}
              disabled={!code || isOffline}
              tabIndex={isOffline ? -1 : undefined}
              title="点击复制投屏码"
              className="group cursor-pointer rounded-xl px-3 py-2 text-left transition-colors hover:bg-surface-secondary disabled:cursor-default disabled:hover:bg-transparent"
            >
              <div className="font-mono text-5xl font-semibold tracking-[0.18em] tabular-nums sm:text-[56px]">
                {code ? formatCastCode(code) : "······"}
              </div>
            </button>

            <div className="flex size-[176px] shrink-0 items-center justify-center rounded-xl border border-separator bg-white p-3">
              {code ? (
                <QRCodeSVG value={code} size={152} level="M" />
              ) : (
                <div className="size-[152px] animate-pulse rounded-lg bg-slate-100" />
              )}
            </div>
          </div>

          {isOffline && (
            <div
              role="status"
              aria-live="polite"
              className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-surface/55 px-6 text-center backdrop-blur-[2px]"
            >
              <WifiOff className="mb-1 size-5 text-danger" />
              <div className="text-sm font-medium text-foreground">无法连接到服务器</div>
              <div className="flex items-center gap-2 text-xs text-muted">
                <span>
                  {wsState === "connecting" ? "正在重新连接…" : "当前已离线，将自动重连"}
                </span>
                {wsState === "disconnected" && (
                  <button
                    type="button"
                    onClick={onReconnect}
                    className="cursor-pointer font-medium text-accent hover:underline"
                  >
                    立即重试
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-separator px-6 py-3.5 text-[13px] text-muted">
          <button
            type="button"
            onClick={onEditName}
            title="点击修改接收端名称"
            className="inline-flex max-w-[260px] cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-default hover:text-foreground"
          >
            <span className={cn("size-2 shrink-0 rounded-full", dotClass)} />
            <span className="truncate font-medium text-foreground">{receiverName}</span>
          </button>

          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 select-none">
              <span>需确认</span>
              <Switch checked={requireApproval} onCheckedChange={onToggleApproval} />
            </label>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onRefreshCode}
              disabled={wsState !== "ready"}
              title="更换投屏码"
              aria-label="更换投屏码"
            >
              <RefreshCw className="size-4" />
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
