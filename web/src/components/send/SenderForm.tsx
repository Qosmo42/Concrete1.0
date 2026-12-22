import type { FormEvent } from "react";
import { Camera, Loader2, Mic, MicOff, Monitor, SlidersHorizontal } from "lucide-react";
import { AndroidDownloadLink } from "@/components/common/AndroidDownloadLink";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SenderStatus } from "@/hooks/useSenderSession";
import { preloadChallengeSolver } from "@/services/challenge";
import type { MediaSource } from "@/types/cast";
import { cn } from "@/utils/cn";
import { formatCastCode } from "@/utils/format";

interface SenderFormProps {
  code: string;
  source: MediaSource;
  micEnabled: boolean;
  status: SenderStatus;
  receiverName: string;
  pairCode: string;
  challengeEnabled: boolean;
  onCodeChange: (value: string) => void;
  onSourceChange: (source: MediaSource) => void;
  onToggleMic: () => void;
  onOpenSettings: () => void;
  onStart: () => void;
  onCancel: () => void;
}

export function SenderForm({
  code,
  source,
  micEnabled,
  status,
  receiverName,
  pairCode,
  challengeEnabled,
  onCodeChange,
  onSourceChange,
  onToggleMic,
  onOpenSettings,
  onStart,
  onCancel,
}: SenderFormProps) {
  const busy = status === "preparing" || status === "waiting";
  const canStart = code.length === 6 && !busy;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (canStart) onStart();
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
      <form
        onSubmit={handleSubmit}
        className="surface-card w-full max-w-[380px] space-y-4 p-6"
      >
        <Input
          type="text"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="one-time-code"
          spellCheck={false}
          aria-label="6 位投屏码"
          placeholder="输入投屏码"
          value={formatCastCode(code)}
          onChange={(e) => {
            onCodeChange(e.target.value);
            if (challengeEnabled && e.target.value.trim().length > 0) {
              preloadChallengeSolver();
            }
          }}
          disabled={busy}
          autoFocus
          className="h-14 text-center font-mono text-[26px] font-semibold tracking-[0.22em] tabular-nums placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:tracking-normal"
        />

        <div className="flex items-center gap-2">
          <div
            role="radiogroup"
            aria-label="画面来源"
            className="grid flex-1 grid-cols-2 rounded-[9px] bg-surface-secondary p-0.5"
          >
            <button
              type="button"
              role="radio"
              aria-checked={source === "screen"}
              disabled={busy}
              onClick={() => onSourceChange("screen")}
              className={cn(
                "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] text-[13px] font-medium transition-colors disabled:opacity-50",
                source === "screen"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted hover:text-foreground",
              )}
            >
              <Monitor className="size-3.5" />
              屏幕
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={source === "camera"}
              disabled={busy}
              onClick={() => onSourceChange("camera")}
              className={cn(
                "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] text-[13px] font-medium transition-colors disabled:opacity-50",
                source === "camera"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted hover:text-foreground",
              )}
            >
              <Camera className="size-3.5" />
              摄像头
            </button>
          </div>

          <Button
            type="button"
            variant={micEnabled ? "secondary" : "ghost"}
            size="icon"
            disabled={busy}
            onClick={onToggleMic}
            title={micEnabled ? "关闭麦克风" : "开启麦克风"}
            aria-label={micEnabled ? "关闭麦克风" : "开启麦克风"}
            aria-pressed={micEnabled}
            className={cn("size-9 shrink-0", micEnabled && "text-accent")}
          >
            {micEnabled ? <Mic className="size-4" /> : <MicOff className="size-4" />}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={busy}
            onClick={onOpenSettings}
            title="设备与画质设置"
            aria-label="设备与画质设置"
            className="size-9 shrink-0"
          >
            <SlidersHorizontal className="size-4" />
          </Button>
        </div>

        {status === "waiting" && pairCode && (
          <div className="rounded-[10px] border border-separator bg-surface-secondary/60 px-4 py-3 text-center">
            <div className="text-xs text-muted">请在接收端核对配对码</div>
            <div className="mt-1 font-mono text-[24px] font-semibold tracking-[0.22em] text-foreground tabular-nums">
              {formatCastCode(pairCode)}
            </div>
          </div>
        )}

        <div className="space-y-2 pt-1">
          <Button type="submit" size="lg" disabled={!canStart} className="w-full">
            {busy && <Loader2 className="size-4 animate-spin" />}
            {status === "preparing"
              ? "正在连接…"
              : status === "waiting"
                ? `等待${receiverName ? ` ${receiverName} ` : "接收端"}确认…`
                : "开始投屏"}
          </Button>

          {busy && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCancel}
              className="w-full"
            >
              取消
            </Button>
          )}
        </div>
      </form>

      {!busy && <AndroidDownloadLink />}
    </div>
  );
}
