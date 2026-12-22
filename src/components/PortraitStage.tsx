import React, { useEffect, useRef } from 'react';
import { Minimize2, Pause, Play, RotateCcw } from 'lucide-react';
import {
  EngineInfo,
  MODE_META,
  RevealMode,
  SampledPixel,
} from '../engine/portraitEngine';

interface PortraitStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  stageRef: React.RefObject<HTMLDivElement | null>;
  engineInfo: EngineInfo | null;
  loadState: 'loading' | 'ready' | 'error';
  loadError: string | null;
  isFullscreen: boolean;
  isPlaying: boolean;
  progress: number;
  mode: RevealMode;
  statusHeadline: string;
  onRetryLoad: () => void;
  onHoverPixel: (pixel: SampledPixel | null) => void;
  onSampleAt: (nx: number, ny: number) => SampledPixel | null;
  onTogglePlay: () => void;
  onReplay: () => void;
  onSelectMode: (mode: RevealMode) => void;
  onToggleFullscreen: () => void;
}

const MODES: RevealMode[] = ['combined', 'pixel', 'particle', 'ascii'];

export function PortraitStage({
  canvasRef,
  stageRef,
  engineInfo,
  loadState,
  loadError,
  isFullscreen,
  isPlaying,
  progress,
  mode,
  statusHeadline,
  onRetryLoad,
  onHoverPixel,
  onSampleAt,
  onTogglePlay,
  onReplay,
  onSelectMode,
  onToggleFullscreen,
}: PortraitStageProps) {
  const frameWrapRef = useRef<HTMLDivElement | null>(null);
  const aspectRatio = engineInfo?.aspectRatio ?? 921 / 1152;
  const percent = Math.round(progress * 100);

  // Keep canvas intrinsic backing resolution synced to displayed size × DPR
  useEffect(() => {
    const wrap = frameWrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const updateSize = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [canvasRef, aspectRatio, isFullscreen, loadState]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (loadState !== 'ready') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) {
      onHoverPixel(null);
      return;
    }
    onHoverPixel(onSampleAt(nx, ny));
  };

  const handlePointerLeave = () => {
    onHoverPixel(null);
  };

  return (
    <div
      ref={stageRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#050507] p-4 sm:p-6'
          : 'relative flex w-full items-center justify-center'
      }
    >
      {/* Portrait frame preserving exact uploaded image aspect ratio */}
      <div
        ref={frameWrapRef}
        className={
          isFullscreen
            ? 'relative mx-auto overflow-hidden border border-[#22222A] bg-[#070709] shadow-2xl shadow-black/80'
            : 'relative w-full overflow-hidden border border-[#22222A] bg-[#070709] shadow-2xl shadow-black/60'
        }
        style={
          isFullscreen
            ? {
                aspectRatio: `${aspectRatio}`,
                height: 'min(calc(100vh - 108px), calc((100vw - 32px) / ' + aspectRatio + '))',
                width: 'auto',
              }
            : {
                aspectRatio: `${aspectRatio}`,
                maxWidth: '580px',
                maxHeight: 'min(76vh, 760px)',
                width: '100%',
              }
        }
      >
        {/* Subtle optical corner registration marks */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2.5 left-2.5 z-10 h-3.5 w-3.5 border-t border-l border-white/30"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2.5 right-2.5 z-10 h-3.5 w-3.5 border-t border-r border-white/30"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 h-3.5 w-3.5 border-b border-l border-white/30"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2.5 right-2.5 z-10 h-3.5 w-3.5 border-b border-r border-white/30"
        />

        <canvas
          ref={canvasRef}
          aria-label="Digital portrait reconstruction canvas"
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className="block h-full w-full cursor-crosshair touch-none"
        />

        {/* Loading overlay */}
        {loadState === 'loading' && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#070709] px-6 text-center">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#272730] border-t-[#3B82F6]" />
            <p className="font-mono text-xs tracking-wide text-[#9898A3]">
              INITIALIZING DIGITAL PORTRAIT...
            </p>
          </div>
        )}

        {/* Error fallback */}
        {loadState === 'error' && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#070709] px-6 text-center">
            <p className="text-sm font-medium text-[#F4F4F6]">
              Could not load the source portrait image.
            </p>
            {loadError && (
              <p className="max-w-xs text-xs text-[#9898A3]">{loadError}</p>
            )}
            <button
              type="button"
              onClick={onRetryLoad}
              className="rounded-md bg-[#F4F4F6] px-4 py-2 text-xs font-semibold text-[#070709] transition-colors hover:bg-white focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709]"
            >
              Retry Loading
            </button>
          </div>
        )}
      </div>

      {/* Minimal fullscreen control bar */}
      {isFullscreen && (
        <div className="mt-4 flex w-full max-w-[780px] flex-wrap items-center justify-between gap-3 border-t border-[#1D1D24] pt-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="font-mono text-xs tabular-nums text-[#60A5FA]">
              {percent}%
            </span>
            <span className="truncate text-xs font-medium text-[#F4F4F6]">
              {statusHeadline}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 rounded-md bg-[#111116] p-0.5">
              {MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onSelectMode(m)}
                  className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                    mode === m
                      ? 'bg-[#23232E] text-[#F4F4F6]'
                      : 'text-[#8C8C98] hover:text-[#F4F4F6]'
                  }`}
                >
                  {MODE_META[m].label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause animation' : 'Resume animation'}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[#262630] bg-[#111116] text-[#F4F4F6] transition-colors hover:bg-[#1B1B24] focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={onReplay}
              aria-label="Replay animation"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[#262630] bg-[#111116] text-[#F4F4F6] transition-colors hover:bg-[#1B1B24] focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleFullscreen}
              className="flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-[#262630] bg-[#111116] px-3 text-xs font-medium text-[#F4F4F6] transition-colors hover:bg-[#1B1B24] focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              <span>Exit</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
