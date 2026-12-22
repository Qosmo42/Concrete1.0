import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  classifyMediaError,
  stopMediaStream,
  unsupportedMediaError,
  type MediaErrorInfo,
} from "@/services/media";

interface MicLevelMeterProps {
  deviceId: string;
  onGranted: () => void;
}

export function MicLevelMeter({ deviceId, onGranted }: MicLevelMeterProps) {
  const supported = typeof navigator.mediaDevices?.getUserMedia === "function";
  const barRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<MediaErrorInfo | null>(() =>
    supported ? null : unsupportedMediaError("audio"),
  );

  useEffect(() => {
    if (!supported) return;
    const md = navigator.mediaDevices;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let rafId: number | null = null;
    let smoothed = 0;

    const start = async () => {
      try {
        stream = await md.getUserMedia({
          audio: deviceId ? { deviceId: { exact: deviceId } } : true,
          video: false,
        });
        if (cancelled) {
          stopMediaStream(stream);
          return;
        }
        setError(null);
        onGranted();
        audioCtx = new AudioContext();
        if (audioCtx.state === "suspended") {
          void audioCtx.resume().catch(() => {});
        }
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (cancelled) return;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (const sample of data) {
            const norm = (sample - 128) / 128;
            sum += norm * norm;
          }
          const rms = Math.sqrt(sum / data.length);
          const target = Math.min(1, rms * 3.5);
          const alpha = target > smoothed ? 0.45 : 0.14;
          smoothed += (target - smoothed) * alpha;
          if (smoothed < 0.002) smoothed = 0;
          if (barRef.current) {
            barRef.current.style.transform = `scaleX(${smoothed.toFixed(4)})`;
          }
          rafId = window.requestAnimationFrame(tick);
        };
        rafId = window.requestAnimationFrame(tick);
      } catch (err) {
        if (!cancelled) {
          setError(classifyMediaError(err, "audio"));
        }
      }
    };
    void start();

    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (audioCtx) void audioCtx.close().catch(() => {});
      stopMediaStream(stream);
    };
  }, [attempt, deviceId, onGranted, supported]);

  if (error) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-[9px] border border-separator bg-surface-secondary/50 px-3 py-2">
        <div className="min-w-0">
          <div className="text-xs font-medium text-foreground">{error.message}</div>
          {error.hint && <div className="text-[11px] text-muted">{error.hint}</div>}
        </div>
        {error.canRetry && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="shrink-0"
            onClick={() => {
              setError(null);
              setAttempt((n) => n + 1);
            }}
          >
            重新授权
          </Button>
        )}
      </div>
    );
  }

  return (
    <div
      role="meter"
      aria-label="麦克风音量"
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2 w-full overflow-hidden rounded-full bg-surface-secondary"
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left rounded-full bg-accent will-change-transform"
        style={{ transform: "scaleX(0)" }}
      />
    </div>
  );
}
