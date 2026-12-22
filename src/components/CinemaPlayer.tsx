import { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  FILM_CHAPTERS,
  TOTAL_DURATION,
  formatTimecode,
  getChapterAtTime,
  type FilmChapter,
} from '../film/chapters';

interface CinemaPlayerProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  currentTime: number;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  playbackRate: number;
  loop: boolean;
  isExporting: boolean;
  exportProgress: number;
  exportStatusLabel?: string;
  exportError: string | null;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onRestart: () => void;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onToggleMute: () => void;
  onVolumeChange: (val: number) => void;
  onCycleSpeed: () => void;
  onToggleLoop: () => void;
  onDismissExportError: () => void;
}

export function CinemaPlayer({
  canvasRef,
  currentTime,
  isPlaying,
  isMuted,
  volume,
  playbackRate,
  loop,
  isExporting,
  exportProgress,
  exportStatusLabel,
  exportError,
  onTogglePlay,
  onSeek,
  onRestart,
  onPrevChapter,
  onNextChapter,
  onToggleMute,
  onVolumeChange,
  onCycleSpeed,
  onToggleLoop,
  onDismissExportError,
}: CinemaPlayerProps) {
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{
    time: number;
    pct: number;
    chapter: FilmChapter;
  } | null>(null);

  const activeChapter = getChapterAtTime(currentTime);
  const progressPct = (currentTime / TOTAL_DURATION) * 100;

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!stageContainerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await stageContainerRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if fullscreen restricted inside iframe
    }
  };

  const getTimeFromPointer = (clientX: number) => {
    if (!trackRef.current) return 0;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * TOTAL_DURATION;
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    onSeek(getTimeFromPointer(e.clientX));
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const t = ratio * TOTAL_DURATION;
    setHoverInfo({ time: t, pct: ratio * 100, chapter: getChapterAtTime(t) });
    if (isDragging) {
      onSeek(t);
    }
  };

  const handleTrackPointerUp = () => {
    setIsDragging(false);
  };

  return (
    <section
      id="film"
      ref={stageContainerRef}
      className={`mx-auto w-full ${
        isFullscreen ? 'flex h-screen flex-col justify-center bg-[#050505] p-4' : 'max-w-[1380px] px-6 pt-8 lg:px-10 lg:pt-10'
      }`}
    >
      {/* Subtle unboxed title lockup above the cinema stage */}
      {!isFullscreen && (
        <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#A1A1AA]">
              Commemorative Short Film · 1996 – 2026
            </p>
            <h1 className="mt-1.5 font-serif text-3xl font-light tracking-tight text-[#F5F5F7] text-balance sm:text-5xl">
              Google: 30 Years of Curiosity
            </h1>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#A1A1AA] md:text-right">
            Eighteen connected eras — from Search, Gmail, Maps, Translate, and
            YouTube to Open Source, Pixel, Nest, Waymo, DeepMind, Quantum, Clean
            Energy, and AI — scored and rendered live.
          </p>
        </div>
      )}

      {/* Dominant 16:9 Cinema Canvas Frame */}
      <div className="relative overflow-hidden rounded-2xl bg-[#050505] ring-1 ring-white/10 shadow-[0_32px_90px_rgba(0,0,0,0.75)]">
        <div
          className="relative aspect-video w-full cursor-pointer select-none overflow-hidden bg-[#050505]"
          onClick={onTogglePlay}
          role="button"
          tabIndex={0}
          aria-label={isPlaying ? 'Pause film' : 'Play film'}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onTogglePlay();
            }
          }}
        >
          <canvas
            ref={canvasRef}
            className="block h-full w-full object-contain"
          />

          {/* Subtle paused indicator overlay */}
          {!isPlaying && !isExporting && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30 backdrop-blur-[2px] transition-opacity">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-white/95 text-[#050505] shadow-2xl">
                <Play className="ml-1 h-8 w-8 fill-current" />
              </div>
            </div>
          )}

          {/* Export Recording Banner */}
          {isExporting && (
            <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 to-transparent px-6 py-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#F5F5F7]">
                <span>{exportStatusLabel || 'Encoding 1080p 60fps MP4 (H.264 / AAC)'}</span>
                <span className="font-mono tabular-nums">
                  {Math.round(exportProgress * 100)}%
                </span>
              </div>
              <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-[#4285F4] transition-all duration-100"
                  style={{ width: `${exportProgress * 100}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Docked Theater Control Deck */}
        <div className="border-t border-white/8 bg-[#0B0C10] px-4 py-3 sm:px-6 sm:py-4">
          {/* Interactive chapter-segmented scrubber */}
          <div className="relative mb-3">
            {/* Hover preview tooltip */}
            {hoverInfo && (
              <div
                className="pointer-events-none absolute -top-11 z-20 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/12 bg-[#14161D] px-2.5 py-1 text-xs text-[#F5F5F7] shadow-lg"
                style={{ left: `${Math.max(8, Math.min(92, hoverInfo.pct))}%` }}
              >
                <span className="font-medium">{hoverInfo.chapter.title}</span>
                <span className="mx-1.5 text-white/30">·</span>
                <span className="font-mono tabular-nums text-[#A1A1AA]">
                  {formatTimecode(hoverInfo.time)}
                </span>
              </div>
            )}

            <div
              ref={trackRef}
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerUp}
              onPointerLeave={() => {
                setHoverInfo(null);
                setIsDragging(false);
              }}
              className="group relative flex h-6 cursor-pointer items-center touch-none"
              role="slider"
              aria-label="Film timeline"
              aria-valuemin={0}
              aria-valuemax={TOTAL_DURATION}
              aria-valuenow={Math.round(currentTime)}
              tabIndex={0}
            >
              {/* Base track */}
              <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/15 transition-all group-hover:h-1.5">
                {/* Chapter segment separators */}
                {FILM_CHAPTERS.slice(1).map((ch) => (
                  <div
                    key={ch.id}
                    className="absolute top-0 bottom-0 z-10 w-[2px] bg-[#0B0C10]"
                    style={{ left: `${(ch.start / TOTAL_DURATION) * 100}%` }}
                  />
                ))}
                {/* Active progress fill */}
                <div
                  className="h-full rounded-full transition-colors"
                  style={{
                    width: `${progressPct}%`,
                    backgroundColor: activeChapter.accent,
                  }}
                />
              </div>

              {/* Scrubber knob */}
              <div
                className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F5F5F7] shadow-md transition-transform group-hover:scale-110"
                style={{ left: `${progressPct}%` }}
              />
            </div>

            {/* Subtle unboxed chapter tick labels on desktop */}
            <div className="mt-1 hidden justify-between gap-1 overflow-hidden text-[10px] text-[#71717A] xl:flex">
              {FILM_CHAPTERS.map((ch) => {
                const isActive = ch.id === activeChapter.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onSeek(ch.start + 0.05)}
                    className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#F5F5F7] ${
                      isActive ? 'font-medium text-[#F5F5F7]' : ''
                    }`}
                  >
                    {ch.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary transport row */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <button
                type="button"
                onClick={onPrevChapter}
                title="Previous chapter"
                aria-label="Previous chapter"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-white/8 hover:text-[#F5F5F7]"
              >
                <SkipBack className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                aria-label={isPlaying ? 'Pause film' : 'Play film'}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F5F5F7] text-[#050505] transition-transform hover:scale-105 active:scale-95"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={onNextChapter}
                title="Next chapter"
                aria-label="Next chapter"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-white/8 hover:text-[#F5F5F7]"
              >
                <SkipForward className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onRestart}
                title="Restart film"
                aria-label="Restart film"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-white/8 hover:text-[#F5F5F7]"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              {/* Timecode + Current Chapter */}
              <div className="ml-1 flex items-center gap-2 text-xs sm:ml-2 sm:text-sm">
                <span className="font-mono tabular-nums text-[#F5F5F7]">
                  {formatTimecode(currentTime)}
                </span>
                <span className="text-white/25">/</span>
                <span className="font-mono tabular-nums text-[#71717A]">
                  {formatTimecode(TOTAL_DURATION)}
                </span>
                <span className="hidden text-white/20 sm:inline">·</span>
                <span className="hidden truncate font-medium text-[#D4D4D8] sm:inline">
                  {activeChapter.title}
                </span>
              </div>
            </div>

            {/* Right audio, speed, loop, fullscreen controls */}
            <div className="flex items-center gap-2 sm:gap-3">
              {/* Volume + Sound Toggle */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    isMuted
                      ? 'bg-[#4285F4]/15 text-[#93C5FD] hover:bg-[#4285F4]/25'
                      : 'text-[#D4D4D8] hover:bg-white/8 hover:text-[#F5F5F7]'
                  }`}
                  aria-label={isMuted ? 'Unmute soundtrack' : 'Mute soundtrack'}
                >
                  {isMuted ? (
                    <>
                      <VolumeX className="h-4 w-4" />
                      <span className="hidden sm:inline">Enable Sound</span>
                    </>
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                {!isMuted && (
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={volume}
                    onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                    aria-label="Soundtrack volume"
                    className="cinema-slider hidden w-20 sm:block"
                  />
                )}
              </div>

              <button
                type="button"
                onClick={onCycleSpeed}
                title="Playback speed"
                className="h-9 min-w-[44px] whitespace-nowrap shrink-0 rounded-lg px-2 font-mono text-xs tabular-nums text-[#A1A1AA] transition-colors hover:bg-white/8 hover:text-[#F5F5F7]"
              >
                {playbackRate}×
              </button>

              <button
                type="button"
                onClick={onToggleLoop}
                title={loop ? 'Loop enabled' : 'Loop disabled'}
                aria-label="Toggle loop"
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                  loop
                    ? 'bg-white/10 text-[#F5F5F7]'
                    : 'text-[#71717A] hover:bg-white/8 hover:text-[#D4D4D8]'
                }`}
              >
                <Repeat className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-white/8 hover:text-[#F5F5F7]"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Inline error notice if WebM export unavailable in browser */}
      {exportError && (
        <div className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-[#EA4335]/30 bg-[#EA4335]/10 px-4 py-3 text-xs text-[#FCA5A5]">
          <span>{exportError}</span>
          <button
            type="button"
            onClick={onDismissExportError}
            className="whitespace-nowrap shrink-0 font-medium text-white underline-offset-4 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}
    </section>
  );
}
