/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlRail } from './components/ControlRail';
import { PortraitStage } from './components/PortraitStage';
import {
  EngineInfo,
  MODE_META,
  PortraitRevealEngine,
  RevealMode,
  SampledPixel,
  getStageStatus,
} from './engine/portraitEngine';

const SOURCE_IMAGE_URL = '/assets/aistudio/Lae_Dooba_______95d465ec.webp';
const MODE_ORDER: RevealMode[] = ['combined', 'pixel', 'particle', 'ascii'];

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PortraitRevealEngine | null>(null);

  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [engineInfo, setEngineInfo] = useState<EngineInfo | null>(null);
  const [mode, setMode] = useState<RevealMode>('combined');
  const [progress, setProgress] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Mutable animation loop refs for smooth 60fps rendering
  const progressRef = useRef(0);
  const modeRef = useRef<RevealMode>('combined');
  const isPlayingRef = useRef(true);
  const elapsedRef = useRef(0);
  const lastUiSyncRef = useRef(0);
  const seedCounterRef = useRef(1337);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // Draw current frame immediately (used on scrub, resize, pause, mode switch)
  const drawFrame = useCallback(() => {
    const engine = engineRef.current;
    const canvas = canvasRef.current;
    if (!engine || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (canvas.width === 0 || canvas.height === 0) return;

    engine.render(
      ctx,
      canvas.width,
      canvas.height,
      modeRef.current,
      progressRef.current,
      elapsedRef.current
    );
  }, []);

  // Load exact uploaded local portrait image into the Canvas engine
  useEffect(() => {
    let cancelled = false;
    setLoadState('loading');
    setLoadError(null);

    const img = new Image();
    img.decoding = 'async';

    img.onload = () => {
      if (cancelled) return;
      try {
        const isCompact = window.innerWidth < 640;
        const engine = new PortraitRevealEngine(img, isCompact);
        engineRef.current = engine;
        setEngineInfo(engine.getInfo());
        progressRef.current = 0;
        elapsedRef.current = 0;
        isPlayingRef.current = true;
        setProgress(0);
        setIsPlaying(true);
        setLoadState('ready');
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Unable to process portrait image.');
        setLoadState('error');
      }
    };

    img.onerror = () => {
      if (cancelled) return;
      setLoadError('The local portrait asset could not be loaded.');
      setLoadState('error');
    };

    img.src = SOURCE_IMAGE_URL;

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  // Main requestAnimationFrame rendering loop
  useEffect(() => {
    if (loadState !== 'ready') return;

    let rafId = 0;
    let lastTime = performance.now();
    lastUiSyncRef.current = lastTime;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      elapsedRef.current += dt;

      if (isPlayingRef.current && progressRef.current < 1) {
        const duration = MODE_META[modeRef.current].durationSec;
        const nextProgress = Math.min(1, progressRef.current + dt / duration);
        progressRef.current = nextProgress;

        if (nextProgress >= 1) {
          isPlayingRef.current = false;
          setProgress(1);
          setIsPlaying(false);
        } else if (now - lastUiSyncRef.current > 40) {
          lastUiSyncRef.current = now;
          setProgress(nextProgress);
        }
      }

      drawFrame();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [loadState, drawFrame]);

  const handleReplay = useCallback(() => {
    seedCounterRef.current += 97;
    if (engineRef.current) {
      engineRef.current.reseed(seedCounterRef.current);
    }
    progressRef.current = 0;
    elapsedRef.current = 0;
    isPlayingRef.current = true;
    setProgress(0);
    setIsPlaying(true);
    drawFrame();
  }, [drawFrame]);

  const handleSelectMode = useCallback(
    (nextMode: RevealMode) => {
      modeRef.current = nextMode;
      setMode(nextMode);
      seedCounterRef.current += 31;
      if (engineRef.current) {
        engineRef.current.reseed(seedCounterRef.current);
      }
      progressRef.current = 0;
      elapsedRef.current = 0;
      isPlayingRef.current = true;
      setProgress(0);
      setIsPlaying(true);
      drawFrame();
    },
    [drawFrame]
  );

  const handleTogglePlay = useCallback(() => {
    if (progressRef.current >= 0.999) {
      handleReplay();
      return;
    }
    const next = !isPlayingRef.current;
    isPlayingRef.current = next;
    setIsPlaying(next);
  }, [handleReplay]);

  const handleSampleAt = useCallback((nx: number, ny: number): SampledPixel | null => {
    if (!engineRef.current) return null;
    return engineRef.current.sampleColorAt(nx, ny);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const stageEl = stageRef.current;
    if (!isFullscreen) {
      setIsFullscreen(true);
      if (stageEl && typeof stageEl.requestFullscreen === 'function') {
        try {
          await stageEl.requestFullscreen();
        } catch {
          // Safe fallback: CSS fullscreen overlay stays active inside iframe sandboxes
        }
      }
    } else {
      setIsFullscreen(false);
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        try {
          await document.exitFullscreen();
        } catch {
          // Ignore exit errors
        }
      }
    }
  }, [isFullscreen]);

  // Keep fullscreen state in sync with native ESC exit
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.code === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'r' || e.key === 'R') {
        handleReplay();
      } else if (e.key === 'f' || e.key === 'F') {
        void handleToggleFullscreen();
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        handleSelectMode(MODE_ORDER[idx]);
      }
    };

    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, handleTogglePlay, handleReplay, handleToggleFullscreen, handleSelectMode]);

  const status = getStageStatus(mode, progress);

  return (
    <div className="flex min-h-screen flex-col bg-[#070709] text-[#F4F4F6]">
      {/* Minimal single-row header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-[#18181F] px-5 sm:px-8">
        <span className="font-display text-base font-semibold tracking-tight text-[#F4F4F6] whitespace-nowrap shrink-0">
          Digital Portrait Reveal
        </span>
      </header>

      {/* Main workspace: portrait canvas + single Animation Again button */}
      <main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col items-center justify-center gap-8 px-5 py-7 sm:px-8 sm:py-10 lg:flex-row lg:items-center lg:gap-12">
        <div className="flex w-full flex-1 items-center justify-center">
          <PortraitStage
            canvasRef={canvasRef}
            stageRef={stageRef}
            engineInfo={engineInfo}
            loadState={loadState}
            loadError={loadError}
            isFullscreen={isFullscreen}
            isPlaying={isPlaying}
            progress={progress}
            mode={mode}
            statusHeadline={status.headline}
            onRetryLoad={() => setReloadToken((n) => n + 1)}
            onHoverPixel={() => {}}
            onSampleAt={handleSampleAt}
            onTogglePlay={handleTogglePlay}
            onReplay={handleReplay}
            onSelectMode={handleSelectMode}
            onToggleFullscreen={() => void handleToggleFullscreen()}
          />
        </div>

        <ControlRail onReplay={handleReplay} />
      </main>
    </div>
  );
}
