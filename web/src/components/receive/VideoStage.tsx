import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Activity,
  Maximize2,
  Minimize2,
  PhoneOff,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { StreamStatsOverlay } from "@/components/receive/StreamStatsOverlay";
import type { ActiveCastPeer, TransportMode } from "@/types/cast";
import { cn } from "@/utils/cn";

const ROTATION_ANIMATION_MS = 200;

interface VideoStageProps {
  stream: MediaStream | null;
  peer: ActiveCastPeer;
  transport: TransportMode;
  getStats: () => Promise<RTCStatsReport | null>;
  onDisconnect: () => void;
}

export function VideoStage({
  stream,
  peer,
  transport,
  getStats,
  onDisconnect,
}: VideoStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const rotateAnimRef = useRef<Animation | null>(null);

  const [muted, setMuted] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [animatingToZero, setAnimatingToZero] = useState(false);
  const [rotationSeq, setRotationSeq] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [needClickPlay, setNeedClickPlay] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }
    if (!stream) return;

    const tryPlay = async () => {
      try {
        await video.play();
        setNeedClickPlay(false);
      } catch {
        video.muted = true;
        setMuted(true);
        try {
          await video.play();
          setNeedClickPlay(false);
        } catch {
          setNeedClickPlay(true);
        }
      }
    };
    void tryPlay();
  }, [stream]);

  useEffect(() => {
    const onFsChange = () => {
      setFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    window.addEventListener("click", closeMenu);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [contextMenu]);

  const useCanvas = rotation !== 0 || animatingToZero;

  useLayoutEffect(() => {
    if (!useCanvas) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cancelled = false;
    let frameHandle: number | null = null;
    let usingVfc = false;

    const drawRotated = () => {
      if (cancelled || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (vw <= 0 || vh <= 0) return;

      const sideways = rotation === 90 || rotation === 270;
      const targetW = sideways ? vh : vw;
      const targetH = sideways ? vw : vh;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      if (rotation === 90) {
        ctx.setTransform(0, 1, -1, 0, vh, 0);
      } else if (rotation === 180) {
        ctx.setTransform(-1, 0, 0, -1, vw, vh);
      } else if (rotation === 270) {
        ctx.setTransform(0, -1, 1, 0, 0, vw);
      } else {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      ctx.drawImage(video, 0, 0, vw, vh);
    };

    const scheduleNext = () => {
      if (cancelled) return;
      if (typeof video.requestVideoFrameCallback === "function") {
        usingVfc = true;
        frameHandle = video.requestVideoFrameCallback(() => {
          drawRotated();
          scheduleNext();
        });
      } else {
        usingVfc = false;
        frameHandle = window.requestAnimationFrame(() => {
          drawRotated();
          scheduleNext();
        });
      }
    };

    drawRotated();
    scheduleNext();
    video.addEventListener("loadeddata", drawRotated);
    video.addEventListener("resize", drawRotated);

    return () => {
      cancelled = true;
      video.removeEventListener("loadeddata", drawRotated);
      video.removeEventListener("resize", drawRotated);
      if (frameHandle !== null) {
        if (usingVfc && typeof video.cancelVideoFrameCallback === "function") {
          video.cancelVideoFrameCallback(frameHandle);
        } else {
          window.cancelAnimationFrame(frameHandle);
        }
      }
    };
  }, [rotation, stream, useCanvas]);

  useLayoutEffect(() => {
    if (rotationSeq === 0 || !useCanvas) return;
    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    rotateAnimRef.current?.cancel();
    const anim = canvas.animate(
      [{ transform: "rotate(-90deg)" }, { transform: "rotate(0deg)" }],
      { duration: ROTATION_ANIMATION_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    rotateAnimRef.current = anim;
    return () => {
      anim.cancel();
    };
  }, [rotationSeq, useCanvas]);

  useEffect(() => {
    if (!animatingToZero) return;
    const timer = window.setTimeout(() => {
      setAnimatingToZero(false);
    }, ROTATION_ANIMATION_MS);
    return () => window.clearTimeout(timer);
  }, [animatingToZero, rotationSeq]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  const revealControls = () => {
    setControlsVisible(true);
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3000);
  };

  const toggleFullscreen = async () => {
    const target = containerRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await target.requestFullscreen();
      }
    } catch {}
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const next = !muted;
    video.muted = next;
    setMuted(next);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const menuWidth = 176;
    const menuHeight = 48;
    const x = Math.min(e.clientX, Math.max(8, window.innerWidth - menuWidth - 8));
    const y = Math.min(e.clientY, Math.max(8, window.innerHeight - menuHeight - 8));
    setContextMenu({ x, y });
  };

  const handleRotate = () => {
    const next = (rotation + 90) % 360;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setRotation(next);
    setAnimatingToZero(next === 0 && !reduceMotion);
    setRotationSeq((n) => n + 1);
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={revealControls}
      onTouchStart={revealControls}
      onContextMenu={handleContextMenu}
      className="fixed inset-0 z-40 flex h-screen w-screen items-center justify-center overflow-hidden bg-black select-none"
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={cn(
          "h-full w-full object-contain",
          useCanvas && "pointer-events-none opacity-0",
        )}
      />

      {useCanvas && (
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
        />
      )}

      {!stream && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-white/70">
          正在建立画面传输…
        </div>
      )}

      {needClickPlay && stream && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50">
          <button
            type="button"
            onClick={() => {
              const video = videoRef.current;
              if (!video) return;
              void video.play().then(() => setNeedClickPlay(false));
            }}
            className="cursor-pointer rounded-xl bg-accent px-5 py-2.5 text-sm font-medium text-white"
          >
            点击播放画面
          </button>
        </div>
      )}

      {showStats && (
        <StreamStatsOverlay
          videoRef={videoRef}
          peer={peer}
          transport={transport}
          getStats={getStats}
          onClose={() => setShowStats(false)}
        />
      )}

      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-46 min-w-[168px] rounded-lg border border-white/15 bg-neutral-900/92 p-1 shadow-xl backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => {
              setShowStats((prev) => !prev);
              setContextMenu(null);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-white/90 transition-colors hover:bg-white/12"
          >
            <Activity className="size-3.5 text-white/70" />
            <span>{showStats ? "隐藏详细统计信息" : "详细统计信息"}</span>
          </button>
        </div>
      )}

      <div
        className={cn(
          "absolute bottom-6 left-1/2 -translate-x-1/2 transition-opacity duration-200",
          controlsVisible ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <div className="flex items-center gap-1 rounded-full border border-white/12 bg-black/65 p-1.5 backdrop-blur-md">
          <button
            type="button"
            onClick={toggleMute}
            title={muted ? "取消静音" : "静音"}
            aria-label={muted ? "取消静音" : "静音"}
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white"
          >
            {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
          </button>
          <button
            type="button"
            onClick={handleRotate}
            title="旋转 90°"
            aria-label="旋转 90°"
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white"
          >
            <RotateCw className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            title={fullscreen ? "退出全屏" : "全屏"}
            aria-label={fullscreen ? "退出全屏" : "全屏"}
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white"
          >
            {fullscreen ? (
              <Minimize2 className="size-4" />
            ) : (
              <Maximize2 className="size-4" />
            )}
          </button>
          <div className="mx-1 h-4 w-px bg-white/15" />
          <button
            type="button"
            onClick={onDisconnect}
            title="断开投屏"
            aria-label="断开投屏"
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full bg-danger/90 text-white transition-colors hover:bg-danger"
          >
            <PhoneOff className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
