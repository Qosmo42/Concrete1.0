import { useCallback, useEffect, useRef, useState } from 'react';
import { CharacterSelect } from './components/CharacterSelect';
import { GameHud } from './components/GameHud';
import { SettingsModal } from './components/SettingsModal';
import { StartMenu } from './components/StartMenu';
import { WebcamPreview } from './components/WebcamPreview';
import { soundEngine } from './game/audio';
import { FeatherFling2DEngine } from './game/engine2d';
import { HandTracker } from './game/handTracker';
import { loadProgress } from './game/levels';
import {
  loadSettings,
  resetSettings,
  saveSettings,
  type GameSettings,
} from './game/settings';
import type {
  BirdType,
  CameraStatus,
  GameHudSnapshot,
  GestureKind,
  LevelProgress,
} from './game/types';

const INITIAL_HUD: GameHudSnapshot = {
  phase: 'menu',
  levelId: 1,
  levelName: 'Meadow Outpost',
  levelSubtitle: 'Topple your first timber shelter',
  theme: 'meadow',
  score: 0,
  bestScore: 0,
  pigsAlive: 2,
  pigsTotal: 2,
  birdsRemaining: ['chuck', 'blues'],
  activeBird: 'red',
  abilityReady: false,
  isAiming: false,
  aimSource: 'none',
  powerPct: 0,
  yawDeg: 0,
  pitchDeg: 0,
  slowMotion: false,
  starsEarned: 0,
  bonusBirds: 0,
  isNewBest: false,
  handCursor: { x: 0.5, y: 0.5, visible: false, pinching: false },
  popups: [],
  muted: false,
  progressHint: '',
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FeatherFling2DEngine | null>(null);
  const trackerRef = useRef<HandTracker | null>(null);
  const cameraDisabledByUserRef = useRef(false);

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [progress, setProgress] = useState<Record<number, LevelProgress>>(() => loadProgress());
  const [camStatus, setCamStatus] = useState<CameraStatus>('idle');
  const [camError, setCamError] = useState('');
  const [gesture, setGesture] = useState<GestureKind>('none');
  const [hasHand, setHasHand] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [customizingLevelId, setCustomizingLevelId] = useState<number | null>(null);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [characterSelectReturnTo, setCharacterSelectReturnTo] = useState<'menu' | 'level_select'>(
    'menu',
  );

  // Initialize FeatherFling2DEngine (Canvas 2D + Matter.js) & MediaPipe HandTracker once
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new FeatherFling2DEngine(mount, (snapshot) => {
      setHud(snapshot);
      if (snapshot.phase === 'victory') {
        setProgress(loadProgress());
      }
    });
    engine.applySettings(loadSettings());
    engineRef.current = engine;

    const tracker = new HandTracker({
      onStatus: (status, msg) => {
        setCamStatus(status);
        setCamError(msg);
      },
      onHand: (state) => {
        setHasHand(state.hasHand);
        setGesture(state.gesture);
        engineRef.current?.applyHandInput(state);
      },
    });
    trackerRef.current = tracker;

    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);

    const onKeyDown = (e: KeyboardEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (e.code === 'Space') {
        e.preventDefault();
        eng.triggerBirdAbility();
      } else if (e.key === 'r' || e.key === 'R') {
        eng.restartLevel();
      } else if (e.key === 'm' || e.key === 'M') {
        const nextMuted = soundEngine.toggleMute();
        setSettings((prev) => {
          const updated = { ...prev, masterMuted: nextMuted };
          saveSettings(updated);
          return updated;
        });
      } else if (e.key === 'p' || e.key === 'P') {
        eng.togglePrecisionAim();
      } else if (e.key === 'Escape') {
        eng.resetAim();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      tracker.dispose();
      trackerRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keep engine, audio, and reduced-motion DOM attribute synchronized with settings
  useEffect(() => {
    document.documentElement.dataset.reducedMotion = settings.reducedMotion ? 'true' : 'false';
    engineRef.current?.applySettings(settings);
    saveSettings(settings);
  }, [settings]);

  const handleAttachWebcam = useCallback(
    (video: HTMLVideoElement | null, overlay: HTMLCanvasElement | null) => {
      trackerRef.current?.attachElements(video, overlay);
    },
    [],
  );

  const handleStart = useCallback(() => {
    setCustomizingLevelId(null);
    soundEngine.unlock();
    engineRef.current?.startGame(1);
    // Request webcam permission smoothly on Start press (falls back cleanly to mouse if denied)
    if (!cameraDisabledByUserRef.current) {
      void trackerRef.current?.start();
    }
  }, []);

  const handleSelectLevel = useCallback((levelId: number) => {
    setCustomizingLevelId(null);
    soundEngine.unlock();
    engineRef.current?.startGame(levelId);
    if (
      !cameraDisabledByUserRef.current &&
      trackerRef.current &&
      trackerRef.current.getStatus() === 'idle'
    ) {
      void trackerRef.current.start();
    }
  }, []);

  const handleOpenCharacterSelect = useCallback(
    (levelId: number, returnTo: 'menu' | 'level_select') => {
      setCharacterSelectReturnTo(returnTo);
      setCustomizingLevelId(levelId);
    },
    [],
  );

  const handleLaunchCustomSquad = useCallback((levelId: number, squad: BirdType[]) => {
    setCustomizingLevelId(null);
    soundEngine.unlock();
    engineRef.current?.startGame(levelId, squad);
    if (
      !cameraDisabledByUserRef.current &&
      trackerRef.current &&
      trackerRef.current.getStatus() === 'idle'
    ) {
      void trackerRef.current.start();
    }
  }, []);

  const handleRetryCamera = useCallback(() => {
    cameraDisabledByUserRef.current = false;
    void trackerRef.current?.start();
  }, []);

  const handleDisableCamera = useCallback(() => {
    cameraDisabledByUserRef.current = true;
    trackerRef.current?.stop();
  }, []);

  const handleToggleOverlay = useCallback(() => {
    setShowOverlay((prev) => {
      const next = !prev;
      trackerRef.current?.setShowOverlay(next);
      return next;
    });
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    soundEngine.unlock();
    const muted = soundEngine.toggleMute();
    setSettings((prev) => ({ ...prev, masterMuted: muted }));
    setHud((prev) => ({ ...prev, muted }));
  }, []);

  const handleResetSettings = useCallback(() => {
    const fresh = resetSettings();
    setSettings(fresh);
  }, []);

  const showMenu = hud.phase === 'menu' || hud.phase === 'level_select';

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-sky-200 select-none">
      {/* Isolated 2D Canvas container */}
      <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {/* Start Menu, Level Select & Character Select */}
      {showMenu && customizingLevelId !== null && (
        <CharacterSelect
          levelId={customizingLevelId}
          onBack={() => {
            setCustomizingLevelId(null);
            if (characterSelectReturnTo === 'level_select') {
              engineRef.current?.openLevelSelect();
            } else {
              engineRef.current?.openMenu();
            }
          }}
          onLaunch={handleLaunchCustomSquad}
        />
      )}

      {showMenu && customizingLevelId === null && (
        <StartMenu
          mode={hud.phase === 'level_select' ? 'level_select' : 'menu'}
          progress={progress}
          isFullscreen={isFullscreen}
          onStart={handleStart}
          onSelectLevel={handleSelectLevel}
          onOpenLevelSelect={() => engineRef.current?.openLevelSelect()}
          onOpenCharacterSelect={(levelId) => handleOpenCharacterSelect(levelId, 'menu')}
          onCustomizeLevel={(levelId) => handleOpenCharacterSelect(levelId, 'level_select')}
          onBackToMenu={() => engineRef.current?.openMenu()}
          onToggleFullscreen={handleToggleFullscreen}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {/* Active Gameplay HUD */}
      {!showMenu && (
        <>
          <GameHud
            hud={hud}
            isFullscreen={isFullscreen}
            onRestart={() => engineRef.current?.restartLevel()}
            onOpenLevels={() => {
              setProgress(loadProgress());
              engineRef.current?.openLevelSelect();
            }}
            onNextLevel={() => engineRef.current?.nextLevel()}
            onTriggerAbility={() => engineRef.current?.triggerBirdAbility()}
            onToggleMute={handleToggleMute}
            onToggleFullscreen={handleToggleFullscreen}
            onTogglePrecisionAim={() => engineRef.current?.togglePrecisionAim()}
            onOpenSettings={() => setSettingsOpen(true)}
            reducedMotion={settings.reducedMotion}
          />

          {/* Compact Webcam Hand Tracking Preview (tucked beneath top bar on phones) */}
          <div className="pointer-events-none fixed top-[4.5rem] left-2.5 sm:top-auto sm:bottom-4 sm:left-4 z-20">
            <WebcamPreview
              status={camStatus}
              errorMessage={camError}
              gesture={gesture}
              hasHand={hasHand}
              isPulling={hud.isAiming && hud.aimSource === 'hand'}
              showOverlay={showOverlay}
              onAttach={handleAttachWebcam}
              onRetryCamera={handleRetryCamera}
              onDisableCamera={handleDisableCamera}
              onToggleOverlay={handleToggleOverlay}
            />
          </div>
        </>
      )}

      {/* Global Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onReset={handleResetSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
