import {
  Camera,
  FlipHorizontal2,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  SlidersHorizontal,
  Square,
} from "lucide-react";
import { StatusTag } from "@/components/common/StatusTag";
import { Button } from "@/components/ui/button";
import type { MediaSource, TransportMode } from "@/types/cast";
import { cn } from "@/utils/cn";
import { formatDuration } from "@/utils/format";

interface SenderLiveStageProps {
  receiverName: string;
  source: MediaSource;
  micEnabled: boolean;
  cameraMirrored: boolean;
  transport: TransportMode;
  elapsedSeconds: number;
  switchingSource: boolean;
  onSwitchSource: (next: MediaSource) => void;
  onToggleMic: () => void;
  onToggleCameraMirrored: () => void;
  onOpenSettings: () => void;
  onStop: () => void;
}

export function SenderLiveStage({
  receiverName,
  source,
  micEnabled,
  cameraMirrored,
  transport,
  elapsedSeconds,
  switchingSource,
  onSwitchSource,
  onToggleMic,
  onToggleCameraMirrored,
  onOpenSettings,
  onStop,
}: SenderLiveStageProps) {
  const connecting = transport === "connecting";
  const nextSource: MediaSource = source === "screen" ? "camera" : "screen";

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <section className="surface-card w-full max-w-[400px] space-y-5 p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="size-2 shrink-0 animate-pulse rounded-full bg-[var(--success)]" />
            <span className="truncate text-[15px] font-semibold">
              {receiverName || "接收端"}
            </span>
            {connecting && (
              <StatusTag tone="warning" size="sm" dot>
                连接中
              </StatusTag>
            )}
          </div>
          <span className="shrink-0 font-mono text-[13px] text-muted tabular-nums">
            {formatDuration(elapsedSeconds)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={switchingSource}
            onClick={() => onSwitchSource(nextSource)}
            className="flex-1"
          >
            {switchingSource ? (
              <Loader2 className="size-4 animate-spin" />
            ) : nextSource === "camera" ? (
              <Camera className="size-4" />
            ) : (
              <Monitor className="size-4" />
            )}
            {nextSource === "camera" ? "切到摄像头" : "切到屏幕"}
          </Button>

          <Button
            type="button"
            variant="secondary"
            onClick={onToggleMic}
            className="flex-1"
          >
            {micEnabled ? <Mic className="size-4" /> : <MicOff className="size-4" />}
            {micEnabled ? "关闭麦克风" : "开启麦克风"}
          </Button>

          {source === "camera" && (
            <Button
              type="button"
              variant={cameraMirrored ? "secondary" : "ghost"}
              size="icon"
              onClick={onToggleCameraMirrored}
              title={cameraMirrored ? "关闭镜像反转" : "镜像反转"}
              aria-label={cameraMirrored ? "关闭镜像反转" : "镜像反转"}
              aria-pressed={cameraMirrored}
              className={cn("size-9 shrink-0", cameraMirrored && "text-accent")}
            >
              <FlipHorizontal2 className="size-4" />
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onOpenSettings}
            title="投屏设置"
            aria-label="投屏设置"
            className="size-9 shrink-0"
          >
            <SlidersHorizontal className="size-4" />
          </Button>
        </div>

        <Button type="button" variant="danger-soft" onClick={onStop} className="w-full">
          <Square className="size-3.5 fill-current" />
          结束投屏
        </Button>
      </section>
    </div>
  );
}
