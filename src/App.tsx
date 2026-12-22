/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw, Smartphone } from 'lucide-react';
import { BrandAssetsPage } from './components/BrandAssetsPage';
import { BrandMark } from './components/BrandMark';
import { FinishModal } from './components/FinishModal';
import { HudOverlay } from './components/HudOverlay';
import { LapCardModal } from './components/LapCardModal';
import { PauseModal } from './components/PauseModal';
import { SaveManagerModal } from './components/SaveManagerModal';
import { TitleScreen } from './components/TitleScreen';
import { ApexDropEngine, type TouchInputState } from './game/engine';
import type { ParsedBackupResult, SaveBackupPayload } from './game/storage';
import type { CameraMode, GraphicsQuality, HudSnapshot, RaceMode, TrackId } from './game/types';

function detectTouchOrNarrow(): boolean {
  if (typeof window === 'undefined') return false;
  const hasTouch =
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  const narrow = window.innerWidth <= 768;
  return hasTouch || narrow;
}

function detectNarrowPortrait(): boolean {
  if (typeof window === 'undefined') return false;
  const width = window.visualViewport?.width ?? window.innerWidth;
  const height = window.visualViewport?.height ?? window.innerHeight;
  return width < height && width < 640;
}

function isBrandPreviewRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('brand') === '1';
}

export default function App() {
  const showBrandPage = isBrandPreviewRoute();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApexDropEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [mountKey, setMountKey] = useState(0);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(detectTouchOrNarrow);
  const [isNarrowPortrait, setIsNarrowPortrait] = useState<boolean>(detectNarrowPortrait);
  const [dismissedRotatePrompt, setDismissedRotatePrompt] = useState(false);
  const [showSaveManager, setShowSaveManager] = useState(false);
  const [showLapCard, setShowLapCard] = useState(false);

  useEffect(() => {
    const onResize = () => {
      setIsTouchDevice(detectTouchOrNarrow());
      setIsNarrowPortrait(detectNarrowPortrait());
    };
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    if (showBrandPage) return;
    const container = mountRef.current;
    if (!container) return;

    const engine = new ApexDropEngine(container, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    const trackParam = params.get('track');
    if (trackParam === 'sunburst' || trackParam === 'tangerine' || trackParam === 'alpine') {
      engine.selectTrack(trackParam);
    }
    const camParam = params.get('cam');
    if (camParam === 'chase' || camParam === 'rally' || camParam === 'top') {
      engine.setCameraMode(camParam);
    }
    if (params.get('autostart') === '1') {
      engine.startRace(false);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [showBrandPage, mountKey]);

  const handleTouchInput = useCallback((partial: Partial<TouchInputState>) => {
    engineRef.current?.setTouchInput(partial);
  }, []);

  if (showBrandPage) {
    return <BrandAssetsPage />;
  }

  const handleSelectMode = (mode: RaceMode) => engineRef.current?.selectMode(mode);
  const handleSelectTrack = (trackId: TrackId) => engineRef.current?.selectTrack(trackId);
  const handleSelectLivery = (liveryId: string) => engineRef.current?.selectLivery(liveryId);
  const handleSetCameraMode = (mode: CameraMode) => engineRef.current?.setCameraMode(mode);
  const handleCycleCamera = () => engineRef.current?.cycleCamera();
  const handleSetGraphicsQuality = (quality: GraphicsQuality) =>
    engineRef.current?.setGraphicsQuality(quality);
  const handleToggleFullscreen = () => engineRef.current?.toggleFullscreen();
  const handleStartRace = () => {
    setShowSaveManager(false);
    setShowLapCard(false);
    engineRef.current?.startRace(true);
  };
  const handleRestartRace = () => {
    setShowSaveManager(false);
    setShowLapCard(false);
    engineRef.current?.restartRace();
  };
  const handlePause = () => engineRef.current?.togglePause();
  const handleToggleMute = () => engineRef.current?.toggleMute();
  const handleTitle = () => {
    setShowSaveManager(false);
    setShowLapCard(false);
    engineRef.current?.returnToTitle();
  };
  const handleRetryWebgl = () => {
    setHud(null);
    setMountKey((k) => k + 1);
  };
  const handleExportBackup = (): SaveBackupPayload => {
    if (!engineRef.current) {
      throw new Error('Engine not initialized');
    }
    return engineRef.current.getSaveBackupPayload();
  };
  const handleImportBackup = (parsed: ParsedBackupResult) => {
    engineRef.current?.applyImportedBackup(parsed);
  };
  const handleResetAllRecords = () => {
    engineRef.current?.resetAllRecords();
  };

  const showWarmupSplash = !hud?.engineReady && !hud?.webglFailed;
  const showRotatePrompt =
    isNarrowPortrait && !dismissedRotatePrompt && !hud?.webglFailed && !showSaveManager;

  return (
    <main
      className="game-viewport relative"
      onPointerDown={() => engineRef.current?.unlockAudioGesture()}
    >
      {/* Isolated full-bleed WebGL surface — never torn down by HUD re-renders */}
      <div
        key={mountKey}
        ref={mountRef}
        className="game-canvas-layer absolute inset-0 h-full w-full"
      />

      {/* Ceramic shader warm-up splash while WebGL renderer compiles */}
      {showWarmupSplash && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#FAF6EE] px-6 text-center"
          role="status"
          aria-live="polite"
        >
          <BrandMark variant="badge" size={64} className="h-16 w-16 shadow-md" />
          <h1 className="font-display mt-4 text-3xl font-extrabold tracking-tight text-[#171A21]">
            APEX DROP <span className="text-[#E6392E]">3D</span>
          </h1>
          <p className="mt-1.5 text-xs font-bold tracking-[0.16em] text-[#5A6170] uppercase">
            Preparing studio shaders…
          </p>
          <div className="mt-5 h-1.5 w-44 overflow-hidden rounded-full bg-[#ECE5D6]">
            <div className="h-full w-2/3 animate-pulse rounded-full bg-[#E6392E]" />
          </div>
        </div>
      )}

      {/* WebGL initialization failure fallback */}
      {hud?.webglFailed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#FAF6EE] p-6"
          role="alert"
        >
          <div className="ceramic-card-solid my-auto w-full max-w-md rounded-3xl p-6 text-center sm:p-8">
            <div className="mx-auto flex w-fit items-center justify-center">
              <BrandMark variant="badge" size={52} className="h-13 w-13" />
            </div>
            <div className="mx-auto mt-4 flex h-10 w-10 items-center justify-center rounded-full bg-[#E6392E]/12 text-[#E6392E]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="font-display mt-3 text-2xl font-extrabold text-[#171A21]">
              WebGL Unavailable
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-[#5A6170]">
              {hud.webglError ||
                'Your browser could not start a 3D WebGL context for APEX DROP 3D.'}
            </p>
            <ul className="ceramic-well mt-4 space-y-1.5 rounded-2xl px-4 py-3 text-left text-[11px] font-medium text-[#171A21]/85">
              <li>• Enable hardware / graphics acceleration in browser settings.</li>
              <li>• Close other heavy 3D or video tabs and retry.</li>
              <li>• Update your browser or GPU driver to the latest version.</li>
            </ul>
            <button
              type="button"
              onClick={handleRetryWebgl}
              className="enamel-cta mt-5 inline-flex cursor-pointer items-center justify-center gap-2 rounded-full px-6 py-3 font-display text-sm font-extrabold tracking-wide uppercase"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Try Again
            </button>
          </div>
        </div>
      )}

      {/* Active game UI layers */}
      {hud && !hud.webglFailed && (
        <>
          {hud.phase === 'title' && (
            <TitleScreen
              hud={hud}
              onSelectMode={handleSelectMode}
              onSelectTrack={handleSelectTrack}
              onSelectLivery={handleSelectLivery}
              onSetCameraMode={handleSetCameraMode}
              onSetGraphicsQuality={handleSetGraphicsQuality}
              onOpenSaveManager={() => setShowSaveManager(true)}
              onToggleFullscreen={handleToggleFullscreen}
              onStartRace={handleStartRace}
            />
          )}

          {(hud.phase === 'countdown' || hud.phase === 'racing' || hud.phase === 'paused') && (
            <HudOverlay
              hud={hud}
              isTouchDevice={isTouchDevice && hud.phase === 'racing' && !hud.contextLost}
              onPause={handlePause}
              onRestart={handleRestartRace}
              onToggleMute={handleToggleMute}
              onCycleCamera={handleCycleCamera}
              onToggleFullscreen={handleToggleFullscreen}
              onTouchInput={handleTouchInput}
            />
          )}

          {hud.phase === 'paused' && !showSaveManager && (
            <PauseModal
              hud={hud}
              onResume={handlePause}
              onRestart={handleRestartRace}
              onCycleCamera={handleCycleCamera}
              onSetGraphicsQuality={handleSetGraphicsQuality}
              onOpenSaveManager={() => setShowSaveManager(true)}
              onToggleFullscreen={handleToggleFullscreen}
              onTitle={handleTitle}
            />
          )}

          {hud.phase === 'finished' && (
            <FinishModal
              hud={hud}
              onRaceAgain={handleRestartRace}
              onChangeTrack={handleTitle}
              onOpenShareCard={() => setShowLapCard(true)}
            />
          )}

          {hud.phase === 'finished' && showLapCard && (
            <LapCardModal hud={hud} onClose={() => setShowLapCard(false)} />
          )}

          {/* Compact WebGL Context Lost recovery banner */}
          {hud.contextLost && (
            <div
              className="fixed inset-x-0 top-[max(1rem,env(safe-area-inset-top))] z-50 flex justify-center px-4"
              role="alert"
            >
              <div className="ceramic-card-solid flex max-w-sm items-center gap-3 rounded-2xl border-[#E6392E]/40 px-4 py-3 text-left">
                <AlertTriangle className="h-5 w-5 shrink-0 text-[#E6392E]" aria-hidden="true" />
                <div>
                  <div className="font-display text-xs font-extrabold text-[#171A21] uppercase">
                    Display Context Lost
                  </div>
                  <div className="text-[11px] text-[#5A6170]">
                    Race paused safely. Restoring 3D scene automatically…
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Records & Settings modal (Export / Import / Reset / Graphics Quality) */}
          {showSaveManager && (
            <SaveManagerModal
              hud={hud}
              onClose={() => setShowSaveManager(false)}
              onSetGraphicsQuality={handleSetGraphicsQuality}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onResetAllRecords={handleResetAllRecords}
            />
          )}

          {/* Dismissible portrait rotate-to-landscape prompt on narrow mobile screens */}
          {showRotatePrompt && (
            <div
              className="fixed inset-0 z-40 flex items-center justify-center bg-[#171A21]/50 p-5 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
              aria-label="Rotate device suggestion"
            >
              <div className="ceramic-card-solid w-full max-w-xs rounded-3xl p-6 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#1E4ED8]/12 text-[#1E4ED8]">
                  <Smartphone className="h-6 w-6 rotate-90" aria-hidden="true" />
                </div>
                <h2 className="font-display mt-3 text-xl font-extrabold text-[#171A21]">
                  Best in Landscape
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#5A6170]">
                  Rotate your phone sideways for a wider view of upcoming hairpins and thumb controls.
                </p>
                <button
                  type="button"
                  onClick={() => setDismissedRotatePrompt(true)}
                  className="ceramic-btn mt-4 w-full cursor-pointer rounded-full bg-[#171A21] px-4 py-2.5 text-xs font-bold text-[#FAF6EE]"
                >
                  Continue anyway
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}
