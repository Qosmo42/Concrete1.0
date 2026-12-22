import { useEffect, useRef, useState } from "react";
import { FlipHorizontal2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  classifyMediaError,
  getQualityConstraints,
  stopMediaStream,
  unsupportedMediaError,
  type MediaErrorInfo,
} from "@/services/media";
import type { QualityPreset } from "@/types/cast";
import { cn } from "@/utils/cn";

interface CameraPreviewProps {
  deviceId: string;
  quality: QualityPreset;
  mirrored: boolean;
  onToggleMirrored: () => void;
  onGranted: () => void;
}

export function CameraPreview({
  deviceId,
  quality,
  mirrored,
  onToggleMirrored,
  onGranted,
}: CameraPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const supported = typeof navigator.mediaDevices?.getUserMedia === "function";
  const [attempt, setAttempt] = useState(0);
  const [videoSize, setVideoSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const [error, setError] = useState<MediaErrorInfo | null>(() =>
    supported ? null : unsupportedMediaError("video"),
  );

  useEffect(() => {
    if (!supported) return;
    const md = navigator.mediaDevices;
    let cancelled = false;
    let stream: MediaStream | null = null;
    const { width, height, frameRate } = getQualityConstraints(quality);

    const start = async () => {
      try {
        stream = await md.getUserMedia({
          video: {
            width: { ideal: width },
            height: { ideal: height },
            frameRate: { ideal: frameRate },
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          },
          audio: false,
        });
        if (cancelled) {
          stopMediaStream(stream);
          return;
        }
        setError(null);
        onGranted();
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        if (!cancelled) {
          setError(classifyMediaError(err, "video"));
        }
      }
    };
    void start();

    return () => {
      cancelled = true;
      stopMediaStream(stream);
    };
  }, [attempt, deviceId, onGranted, quality, supported]);

  const syncVideoSize = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;
    setVideoSize((prev) =>
      prev && prev.width === video.videoWidth && prev.height === video.videoHeight
        ? prev
        : { width: video.videoWidth, height: video.videoHeight },
    );
  };

  const aspectRatio = videoSize ? `${videoSize.width} / ${videoSize.height}` : undefined;

  return (
    <div className="flex w-full justify-center">
      <div
        className={cn(
          "relative overflow-hidden rounded-[9px] border border-separator bg-black",
          error || !videoSize
            ? "aspect-video w-full"
            : "inline-flex max-h-[280px] max-w-full",
        )}
      >
        {error ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center">
            <div className="text-[13px] font-medium text-white/90">{error.message}</div>
            {error.hint && <div className="text-xs text-white/55">{error.hint}</div>}
            {error.canRetry && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-1"
                onClick={() => {
                  setError(null);
                  setAttempt((n) => n + 1);
                }}
              >
                重新授权
              </Button>
            )}
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={syncVideoSize}
              onResize={syncVideoSize}
              style={aspectRatio ? { aspectRatio } : undefined}
              className={cn(
                "block max-h-[280px] max-w-full object-contain",
                videoSize ? "h-auto w-auto" : "h-full w-full",
                mirrored && "-scale-x-100",
              )}
            />
            <button
              type="button"
              onClick={onToggleMirrored}
              title={mirrored ? "关闭镜像反转" : "镜像反转"}
              aria-label={mirrored ? "关闭镜像反转" : "镜像反转"}
              aria-pressed={mirrored}
              className={cn(
                "absolute top-2 right-2 inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-white/15 backdrop-blur-md transition-colors",
                mirrored
                  ? "bg-accent text-white"
                  : "bg-black/55 text-white/85 hover:bg-black/75 hover:text-white",
              )}
            >
              <FlipHorizontal2 className="size-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
