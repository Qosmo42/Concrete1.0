import { useEffect, useId, useRef, useState } from 'react';
import {
  Award,
  Crosshair,
  Grid2x2,
  Maximize,
  Minimize,
  Play,
  RotateCcw,
  Settings,
  Star,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from 'lucide-react';
import { LEVELS } from '../game/levels';
import {
  BIRD_META,
  type BirdType,
  type GameHudSnapshot,
  type PredictedTarget,
} from '../game/types';
import { BirdPortrait, PigPortrait } from './CharacterPortraits';

interface GameHudProps {
  hud: GameHudSnapshot;
  isFullscreen: boolean;
  onRestart: () => void;
  onOpenLevels: () => void;
  onNextLevel: () => void;
  onTriggerAbility: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onTogglePrecisionAim?: () => void;
  onOpenSettings?: () => void;
  reducedMotion?: boolean;
}

const CONFETTI_PIECES = [
  { left: 4, color: '#facc15', dur: 2.4, delay: 0.04 },
  { left: 9, color: '#38bdf8', dur: 2.7, delay: 0.18 },
  { left: 14, color: '#4ade80', dur: 2.2, delay: 0.09 },
  { left: 19, color: '#fb7185', dur: 2.5, delay: 0.31 },
  { left: 24, color: '#fb923c', dur: 2.3, delay: 0.14 },
  { left: 30, color: '#a78bfa', dur: 2.8, delay: 0.25 },
  { left: 36, color: '#facc15', dur: 2.1, delay: 0.07 },
  { left: 42, color: '#38bdf8', dur: 2.5, delay: 0.22 },
  { left: 48, color: '#4ade80', dur: 2.6, delay: 0.11 },
  { left: 53, color: '#fb7185', dur: 2.3, delay: 0.34 },
  { left: 58, color: '#fb923c', dur: 2.4, delay: 0.17 },
  { left: 64, color: '#facc15', dur: 2.1, delay: 0.03 },
  { left: 70, color: '#a78bfa', dur: 2.6, delay: 0.27 },
  { left: 75, color: '#38bdf8', dur: 2.3, delay: 0.15 },
  { left: 81, color: '#4ade80', dur: 2.5, delay: 0.29 },
  { left: 86, color: '#fb7185', dur: 2.2, delay: 0.08 },
  { left: 91, color: '#facc15', dur: 2.4, delay: 0.21 },
  { left: 96, color: '#fb923c', dur: 2.6, delay: 0.12 },
];

const ABILITY_BUTTON_STYLES: Record<BirdType, string> = {
  red: 'from-rose-400 to-red-600 text-white border-red-800',
  chuck: 'from-yellow-300 to-amber-500 text-slate-950 border-amber-700',
  bomb: 'from-orange-400 to-rose-600 text-white border-rose-800',
  blues: 'from-sky-300 to-blue-500 text-slate-950 border-blue-700',
  matilda: 'from-slate-100 to-amber-200 text-slate-950 border-amber-500',
  terence: 'from-red-500 to-red-800 text-white border-red-950',
  hal: 'from-emerald-400 to-green-600 text-slate-950 border-green-800',
  bubbles: 'from-amber-300 to-orange-500 text-slate-950 border-orange-700',
  stella: 'from-pink-300 to-pink-500 text-slate-950 border-pink-700',
  silver: 'from-slate-200 to-sky-400 text-slate-950 border-slate-600',
};

const TARGET_LABELS: Record<PredictedTarget, { label: string; colorClass: string }> = {
  none: { label: 'Open sky', colorClass: 'text-slate-400' },
  ground: { label: 'Hits ground', colorClass: 'text-slate-300' },
  wood: { label: 'Target: Wood', colorClass: 'text-amber-300' },
  glass: { label: 'Target: Glass', colorClass: 'text-sky-300' },
  stone: { label: 'Target: Stone', colorClass: 'text-slate-200' },
  tnt: { label: 'Target: TNT', colorClass: 'text-orange-300' },
  barrel: { label: 'Target: Barrel', colorClass: 'text-orange-400' },
  obstacle: { label: 'Target: Bumper/Shield', colorClass: 'text-pink-300' },
  pig: { label: 'Target: Pig', colorClass: 'text-emerald-300' },
};

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function GameHud({
  hud,
  isFullscreen,
  onRestart,
  onOpenLevels,
  onNextLevel,
  onTriggerAbility,
  onToggleMute,
  onToggleFullscreen,
  onTogglePrecisionAim,
  onOpenSettings,
  reducedMotion = false,
}: GameHudProps) {
  const showOverlayModal = hud.phase === 'victory' || hud.phase === 'failed';
  const modalTitleId = useId();
  const primaryActionRef = useRef<HTMLButtonElement | null>(null);
  const currentLevel = LEVELS.find((l) => l.id === hud.levelId);
  const thresholds = currentLevel?.starThresholds ?? [6000, 11000, 17000];
  const firstStarTarget = thresholds[0];
  const maxThreshold = Math.max(1, thresholds[2]);
  const bonusScore = hud.phase === 'victory' ? hud.bonusBirds * 3500 : 0;
  const objectiveBonusScore =
    hud.phase === 'victory' && hud.bonusObjective?.achieved ? hud.bonusObjective.reward : 0;
  const fortScore = Math.max(0, hud.score - bonusScore - objectiveBonusScore);
  const bestDisplayed = Math.max(hud.bestScore, hud.score);

  const blocksTotal = hud.blocksTotal ?? 0;
  const blocksDestroyed = hud.blocksDestroyed ?? 0;
  const destructionPct =
    blocksTotal > 0 ? Math.min(100, Math.round((blocksDestroyed / blocksTotal) * 100)) : 0;
  const birdsUsed = hud.birdsUsed ?? 0;
  const birdsTotal = hud.birdsTotal ?? (hud.birdsRemaining.length + (hud.activeBird ? 1 : 0));
  const abilitiesUsed = hud.abilitiesUsed ?? 0;
  const targetMeta = TARGET_LABELS[hud.predictedTarget ?? 'none'];

  // Animated score count-up & star-by-star reward sequence for victory
  const [animProgress, setAnimProgress] = useState(1);
  const [revealedStars, setRevealedStars] = useState(0);

  useEffect(() => {
    if (showOverlayModal) {
      primaryActionRef.current?.focus();
    }
  }, [showOverlayModal, hud.phase]);

  useEffect(() => {
    if (hud.phase !== 'victory') {
      setAnimProgress(1);
      setRevealedStars(0);
      return;
    }

    if (reducedMotion || prefersReducedMotion()) {
      setAnimProgress(1);
      setRevealedStars(hud.starsEarned);
      return;
    }

    setAnimProgress(0);
    setRevealedStars(0);

    let rafId = 0;
    const durationMs = 880;
    const startTs = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTs) / durationMs);
      // Ease-out cubic for snappy landing
      setAnimProgress(1 - Math.pow(1 - t, 3));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);

    const timers: number[] = [];
    for (let s = 1; s <= hud.starsEarned; s++) {
      timers.push(window.setTimeout(() => setRevealedStars(s), 220 + (s - 1) * 320));
    }

    return () => {
      cancelAnimationFrame(rafId);
      for (const id of timers) window.clearTimeout(id);
    };
  }, [hud.phase, hud.levelId, hud.starsEarned, hud.score, reducedMotion]);

  const displayedFort = Math.round(fortScore * animProgress);
  const displayedBonus = Math.round(bonusScore * animProgress);
  const displayedTotal = Math.round(hud.score * animProgress);
  const thresholdFillPct = Math.min(100, Math.round((displayedTotal / maxThreshold) * 100));

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {/* Subtle golden vignette edge while slow motion triggers */}
      {hud.slowMotion && (
        <div className="pointer-events-none absolute inset-0 border-4 border-amber-300/60 animate-slowmo-edge" />
      )}

      {/* Hand aim cursor indicator (mirrored webcam coordinates) */}
      {hud.handCursor.visible && hud.phase === 'aiming' && (
        <div
          className="pointer-events-none fixed z-30 -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
          style={{
            left: `${hud.handCursor.x * 100}%`,
            top: `${hud.handCursor.y * 100}%`,
          }}
        >
          <div className="relative flex items-center justify-center">
            <div
              className={`flex items-center justify-center rounded-full border-2 transition-all duration-75 ${
                hud.handCursor.pinching
                  ? 'h-10 w-10 border-amber-300 bg-amber-300/30 scale-90 shadow-[0_0_16px_rgba(252,211,77,0.55)]'
                  : 'h-12 w-12 border-white bg-sky-400/20 shadow-[0_0_12px_rgba(56,189,248,0.4)]'
              }`}
            >
              <div
                className={`h-2.5 w-2.5 rounded-full ${
                  hud.handCursor.pinching ? 'bg-amber-300' : 'bg-white'
                }`}
              />
            </div>
            {hud.aimSource === 'hand' && hud.isAiming && (
              <span className="absolute -top-7 rounded-md bg-slate-950/88 px-1.5 py-0.5 text-[11px] font-bold text-amber-300 tabular-nums border border-amber-300/40 whitespace-nowrap">
                {hud.powerPct}% · {hud.pitchDeg}°
              </span>
            )}
          </div>
        </div>
      )}

      {/* Floating world-projected score popups */}
      {hud.popups.map((p) => (
        <div
          key={p.id}
          className="animate-float-score font-display pointer-events-none fixed z-20 font-bold tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
          style={{
            left: p.x,
            top: p.y,
            color: p.color,
            fontSize: `${Math.round(22 * (p.scale ?? 1))}px`,
          }}
        >
          {p.text}
        </div>
      ))}

      {/* Top HUD Bar — compact on mobile to stay well within 15% viewport height */}
      <div className="flex items-start justify-between gap-2 sm:gap-4 p-2.5 sm:p-5">
        {/* Top-left: Stage · Score · Pigs */}
        <div className="min-w-0 rounded-2xl bg-slate-950/80 px-3 py-1.5 sm:px-4 sm:py-2.5 text-white shadow-lg border border-white/15 backdrop-blur-sm">
          <div className="truncate font-display text-sm sm:text-lg font-bold leading-tight text-amber-300">
            <span className="tabular-nums">Lv {hud.levelId}</span>
            <span aria-hidden="true" className="mx-1.5 text-amber-300/45">
              ·
            </span>
            <span>{hud.levelName}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs font-semibold text-slate-200 tabular-nums">
            <span>
              <span className="text-slate-400 font-medium mr-1">Score</span>
              {hud.score.toLocaleString()}
            </span>
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span>
              <span className="text-slate-400 font-medium mr-1">Best</span>
              {bestDisplayed.toLocaleString()}
            </span>
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <PigPortrait type="scout" className="h-4 w-4 sm:h-4.5 sm:w-4.5 shrink-0" />
              <span>
                {hud.pigsAlive}/{hud.pigsTotal}
              </span>
            </span>
            {(hud.comboCount ?? 0) >= 2 && (
              <>
                <span aria-hidden="true" className="text-white/30">
                  ·
                </span>
                <span className="text-amber-300 font-bold">
                  Collapse ×{hud.comboCount}
                </span>
              </>
            )}
            {Boolean(hud.windSpeed) && Math.abs(hud.windSpeed ?? 0) > 0 && (
              <>
                <span aria-hidden="true" className="text-white/30">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                  <Wind className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {(hud.windSpeed ?? 0) > 0 ? '→' : '←'} {Math.abs(hud.windSpeed ?? 0)}
                  </span>
                </span>
              </>
            )}
          </div>
          {(hud.mechanicTag || hud.bonusObjective) && (
            <div className="mt-1 hidden sm:flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-medium text-slate-300">
              {hud.mechanicTag && (
                <span className="text-amber-200/90 font-semibold">{hud.mechanicTag}</span>
              )}
              {hud.mechanicTag && hud.bonusObjective && (
                <span aria-hidden="true" className="text-white/25">
                  ·
                </span>
              )}
              {hud.bonusObjective && (
                <span
                  className={`inline-flex items-center gap-1 ${
                    hud.bonusObjective.achieved ? 'text-emerald-300 font-semibold' : 'text-slate-300'
                  }`}
                >
                  <Award className="h-3 w-3 shrink-0" />
                  <span>{hud.bonusObjective.label}</span>
                  {hud.bonusObjective.progressText && !hud.bonusObjective.achieved && (
                    <span className="text-slate-400 tabular-nums">
                      ({hud.bonusObjective.progressText})
                    </span>
                  )}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Top-right: Precision · Restart · Levels · Mute · Fullscreen (>= 44px touch targets on mobile) */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          {onTogglePrecisionAim && (
            <button
              type="button"
              onClick={onTogglePrecisionAim}
              aria-pressed={Boolean(hud.precisionAim)}
              aria-label="Toggle precision aim"
              title="Precision Aim (P)"
              className={`flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold shadow-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                hud.precisionAim
                  ? 'bg-sky-500/90 text-slate-950 border-sky-200 hover:bg-sky-400'
                  : 'bg-slate-950/80 text-white border-white/15 hover:bg-slate-800'
              }`}
            >
              <Crosshair
                className={`h-4 w-4 ${hud.precisionAim ? 'text-slate-950' : 'text-sky-300'}`}
              />
              <span className="hidden sm:inline">Precision</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRestart}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-950/80 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            aria-label="Restart level"
            title="Restart (R)"
          >
            <RotateCcw className="h-4 w-4 text-amber-300" />
            <span className="hidden sm:inline">Restart</span>
          </button>

          <button
            type="button"
            onClick={onOpenLevels}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-950/80 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            aria-label="Level select"
          >
            <Grid2x2 className="h-4 w-4 text-sky-300" />
            <span className="hidden sm:inline">Levels</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-950/80 text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute (M)"
          >
            {hud.muted ? (
              <VolumeX className="h-4 w-4 text-rose-300" />
            ) : (
              <Volume2 className="h-4 w-4 text-white" />
            )}
          </button>

          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-950/80 text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              aria-label="Open settings"
              title="Settings"
            >
              <Settings className="h-4 w-4 text-amber-300" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleFullscreen}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-950/80 text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Slow Motion indicator */}
      {hud.slowMotion && (
        <div className="pointer-events-none fixed left-1/2 top-20 -translate-x-1/2 font-display text-lg font-bold tracking-wider text-amber-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] whitespace-nowrap">
          SLOW MOTION
        </div>
      )}

      {/* Bottom-center: Toast + Power Gauge + Ability CTA + Flock Dock */}
      <div className="pointer-events-none fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:bottom-4 left-1/2 -translate-x-1/2 flex max-w-[calc(100vw-1.5rem)] flex-col items-center gap-2 sm:gap-2.5">
        {hud.progressHint && !showOverlayModal && (
          <div
            key={hud.progressHint}
            className="animate-hint-toast rounded-xl bg-slate-950/88 px-3.5 py-1.5 text-xs font-semibold text-sky-200 shadow-lg border border-sky-300/30 whitespace-nowrap"
          >
            {hud.progressHint}
          </div>
        )}

        {/* Live Power Meter & predicted target readout while stretching the slingshot */}
        {hud.isAiming && (
          <div className="w-60 sm:w-68 rounded-2xl bg-slate-950/88 px-4 py-2.5 text-white shadow-xl border border-white/15 backdrop-blur-sm">
            <div className="mb-1 flex items-center justify-between text-xs font-semibold tabular-nums">
              <span className="text-amber-300">
                {hud.aimSource === 'hand' ? 'Hand Power' : 'Power'} {hud.powerPct}%
                {hud.precisionAim ? ' · Fine' : ''}
              </span>
              <span className="text-slate-300">Angle {hud.pitchDeg}°</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full transition-[width] duration-75"
                style={{
                  width: `${hud.powerPct}%`,
                  background:
                    hud.powerPct > 78
                      ? 'linear-gradient(90deg, #f59e0b, #ef4444)'
                      : hud.powerPct > 45
                        ? 'linear-gradient(90deg, #84cc16, #f59e0b)'
                        : '#38bdf8',
                }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] font-semibold">
              <span className={targetMeta.colorClass}>{targetMeta.label}</span>
              <span className="text-slate-400">
                {hud.aimSource === 'hand' ? 'Release pinch to fire' : 'Release to fire'}
              </span>
            </div>
          </div>
        )}

        {/* Airborne Special Ability CTA & activation feedback styled to active bird */}
        {hud.abilityReady && hud.activeBird && (
          <button
            type="button"
            onClick={onTriggerAbility}
            className={`pointer-events-auto font-display flex min-h-[48px] items-center gap-2 rounded-2xl bg-gradient-to-b px-5 py-2.5 text-sm sm:text-base font-bold shadow-xl border-b-4 hover:brightness-105 active:translate-y-0.5 transition-all cursor-pointer whitespace-nowrap ${reducedMotion ? '' : 'animate-pulse'} ${ABILITY_BUTTON_STYLES[hud.activeBird]}`}
          >
            <Zap className="h-4 w-4 shrink-0 fill-current" />
            <span>
              <span className="hidden sm:inline">Tap / Space: </span>
              {BIRD_META[hud.activeBird].abilityLabel}
            </span>
          </button>
        )}

        {!hud.abilityReady && hud.abilityState === 'active' && hud.activeBird && (
          <div className="pointer-events-none flex min-w-[180px] flex-col items-center gap-1 rounded-2xl bg-slate-950/88 px-4 py-2 text-white shadow-xl border border-amber-300/45 backdrop-blur-sm">
            <div className="font-display flex items-center gap-1.5 text-sm font-bold tracking-wide text-amber-300 whitespace-nowrap">
              <Zap className="h-3.5 w-3.5 fill-current" />
              <span>{hud.abilityCallout || BIRD_META[hud.activeBird].abilityLabel}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full transition-[width] duration-75"
                style={{
                  width: `${hud.abilityFeedbackPct ?? 0}%`,
                  backgroundColor: BIRD_META[hud.activeBird].accent,
                }}
              />
            </div>
          </div>
        )}

        {!hud.abilityReady && hud.abilityState === 'used' && hud.activeBird && (
          <div className="pointer-events-none rounded-xl bg-slate-950/65 px-3 py-1 text-[11px] font-semibold text-slate-300 border border-white/10 whitespace-nowrap">
            {BIRD_META[hud.activeBird].abilityLabel} used
          </div>
        )}

        {/* Flock dock with character portraits */}
        {!showOverlayModal && hud.phase !== 'intro' && (
          <div className="flex items-center gap-2.5 rounded-2xl bg-slate-950/78 px-3 py-1.5 sm:px-4 sm:py-2 border border-white/15 shadow-lg backdrop-blur-sm">
            {hud.activeBird && (
              <div className="flex items-center gap-2 pr-2.5 border-r border-white/15">
                <BirdPortrait
                  type={hud.activeBird}
                  className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 drop-shadow"
                  title={BIRD_META[hud.activeBird].name}
                />
                <div className="flex flex-col leading-tight">
                  <span className="font-display text-xs sm:text-sm font-bold text-white whitespace-nowrap">
                    {BIRD_META[hud.activeBird].name}
                  </span>
                  <span className="hidden sm:inline text-[11px] font-medium text-slate-300 whitespace-nowrap">
                    {BIRD_META[hud.activeBird].abilityLabel}
                  </span>
                </div>
              </div>
            )}
            <div className="flex items-center gap-1 sm:gap-1.5">
              {hud.birdsRemaining.length > 0 ? (
                hud.birdsRemaining.map((bt, idx) => (
                  <BirdPortrait
                    key={`${bt}-${idx}`}
                    type={bt}
                    className="h-6 w-6 sm:h-7 sm:w-7 opacity-90 drop-shadow-sm"
                    title={BIRD_META[bt].name}
                  />
                ))
              ) : (
                <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">
                  Last bird
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Full-screen Victory Celebration / Failure Overlay */}
      {showOverlayModal && (
        <div
          className={`pointer-events-auto animate-backdrop-in fixed inset-0 z-30 flex items-center justify-center overflow-y-auto p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 ${
            hud.phase === 'victory' ? 'bg-slate-950/64 backdrop-blur-xs' : 'bg-rose-950/62 backdrop-blur-xs'
          }`}
        >
          {/* Warm radial spotlight behind victory card */}
          {hud.phase === 'victory' && (
            <div
              className="pointer-events-none absolute inset-0 animate-spotlight-glow"
              style={{
                background:
                  hud.starsEarned >= 1
                    ? 'radial-gradient(circle at 50% 44%, rgba(251,191,36,0.28) 0%, rgba(245,158,11,0.08) 32%, transparent 62%)'
                    : 'radial-gradient(circle at 50% 44%, rgba(56,189,248,0.18) 0%, transparent 56%)',
              }}
            />
          )}

          {/* Subtle crimson vignette on failure */}
          {hud.phase === 'failed' && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(circle at 50% 46%, rgba(244,63,94,0.16) 0%, rgba(15,23,42,0.28) 58%, rgba(15,23,42,0.52) 100%)',
              }}
            />
          )}

          {/* Celebratory confetti burst on victory with >= 1 star */}
          {hud.phase === 'victory' && hud.starsEarned >= 1 && !reducedMotion && (
            <div className="pointer-events-none fixed inset-0 overflow-hidden">
              {CONFETTI_PIECES.map((c, idx) => (
                <span
                  key={idx}
                  className="animate-confetti absolute top-0 h-3.5 w-2 rounded-[2px]"
                  style={{
                    left: `${c.left}%`,
                    backgroundColor: c.color,
                    ['--dur' as string]: `${c.dur}s`,
                    ['--delay' as string]: `${c.delay}s`,
                  }}
                />
              ))}
            </div>
          )}

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={modalTitleId}
            className={`animate-modal-in relative my-auto w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-slate-950/92 p-5 sm:p-8 text-center text-white shadow-2xl border ${
              hud.phase === 'victory' ? 'border-amber-300/40' : 'border-rose-400/35'
            }`}
          >
            <div className="text-xs font-semibold tracking-wide text-slate-300 tabular-nums">
              Level {hud.levelId} · {hud.levelName}
            </div>

            <h2
              id={modalTitleId}
              className={`mt-1 font-display text-3xl sm:text-4xl font-bold ${
                hud.phase === 'victory'
                  ? 'text-amber-300'
                  : 'text-rose-300 animate-fail-shake'
              }`}
            >
              {hud.phase === 'victory' ? 'Level Cleared!' : 'Out of Birds'}
            </h2>

            {hud.phase === 'victory' && hud.isNewBest && (
              <div className="mt-1 text-xs font-bold tracking-wide text-emerald-300">
                New Best Score!
              </div>
            )}

            {/* Star celebration row (Victory) or surviving pigs row (Failed) */}
            {hud.phase === 'victory' ? (
              <div className="my-4 sm:my-5 flex flex-col items-center gap-3">
                <div className="flex items-center justify-center gap-3 sm:gap-4">
                  {[1, 2, 3].map((n) => {
                    const earned = n <= hud.starsEarned;
                    const lit = earned && n <= revealedStars;
                    return (
                      <div key={n} className="relative flex items-center justify-center">
                        {lit && (
                          <span
                            aria-hidden="true"
                            className="animate-star-burst pointer-events-none absolute inset-0 rounded-full border-2 border-amber-300"
                          />
                        )}
                        <Star
                          className={`${
                            n === 2 ? 'h-14 w-14 sm:h-16 sm:w-16 -mt-3' : 'h-11 w-11 sm:h-13 sm:w-13'
                          } transition-colors duration-200 ${
                            lit
                              ? 'fill-amber-400 text-amber-300 animate-star-pop drop-shadow-[0_0_16px_rgba(251,191,36,0.72)]'
                              : 'text-slate-700'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Star threshold progress bar */}
                <div className="w-full max-w-[260px]">
                  <div className="relative h-2 w-full rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-300 transition-[width] duration-75"
                      style={{ width: `${thresholdFillPct}%` }}
                    />
                    {thresholds.map((t, idx) => {
                      const pct = Math.min(100, (t / maxThreshold) * 100);
                      const reached = displayedTotal >= t;
                      return (
                        <span
                          key={t}
                          aria-hidden="true"
                          className={`absolute top-1/2 h-3.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                            reached ? 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.85)]' : 'bg-slate-600'
                          }`}
                          style={{ left: `${pct}%` }}
                          title={`${idx + 1} star: ${t.toLocaleString()}`}
                        />
                      );
                    })}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] font-semibold text-slate-400 tabular-nums">
                    <span>{thresholds[0].toLocaleString()}</span>
                    <span>{thresholds[1].toLocaleString()}</span>
                    <span>{thresholds[2].toLocaleString()}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="my-5 flex flex-col items-center gap-2">
                <div className="flex items-center justify-center gap-2">
                  {Array.from({ length: Math.min(hud.pigsAlive, 5) }).map((_, i) => (
                    <PigPortrait key={i} type="scout" className="h-9 w-9 sm:h-10 sm:w-10" />
                  ))}
                </div>
                <p className="text-sm font-medium text-slate-300 tabular-nums">
                  {hud.pigsAlive} {hud.pigsAlive === 1 ? 'pig' : 'pigs'} left standing
                </p>
                {hud.shotFeedback && (
                  <p className="max-w-xs text-xs font-medium text-sky-200">{hud.shotFeedback}</p>
                )}
              </div>
            )}

            {hud.phase === 'victory' && hud.starsEarned === 0 && (
              <p className="-mt-1 mb-3 text-xs font-medium text-slate-300 tabular-nums">
                Next level unlocked! Reach {firstStarTarget.toLocaleString()} points to earn your first star.
              </p>
            )}

            {/* Performance statistics strip (Victory) */}
            {hud.phase === 'victory' && (
              <div
                className="animate-stat-rise mb-4 grid grid-cols-4 gap-2 border-t border-white/10 pt-3 text-center tabular-nums"
                style={{ animationDelay: '180ms' }}
              >
                <div>
                  <div className="text-[10px] font-medium text-slate-400">Destroyed</div>
                  <div className="font-display text-base font-bold text-amber-300">
                    {destructionPct}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-medium text-slate-400">Birds</div>
                  <div className="font-display text-base font-bold text-white">
                    {birdsUsed}/{Math.max(birdsUsed, birdsTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-medium text-slate-400">Abilities</div>
                  <div className="font-display text-base font-bold text-sky-300">
                    {abilitiesUsed}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-medium text-slate-400">Saved</div>
                  <div className="font-display text-base font-bold text-emerald-300">
                    +{hud.bonusBirds}
                  </div>
                </div>
              </div>
            )}

            {/* Score breakdown (clean unboxed rows) */}
            <div className="mb-6 border-y border-white/10 py-3.5 text-sm tabular-nums">
              {hud.phase === 'victory' ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Fort Score</span>
                    <span className="font-semibold text-white">
                      {displayedFort.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span className="flex items-center gap-2">
                      <span>Bird Bonus</span>
                      {hud.bonusBirds > 0 && (
                        <span className="inline-flex items-center -space-x-1">
                          {Array.from({ length: Math.min(hud.bonusBirds, 4) }).map((_, idx) => (
                            <BirdPortrait
                              key={idx}
                              type={hud.birdsRemaining[idx] ?? hud.activeBird ?? 'red'}
                              className="h-4.5 w-4.5"
                            />
                          ))}
                        </span>
                      )}
                    </span>
                    <span className="font-semibold text-emerald-300">
                      +{displayedBonus.toLocaleString()}
                    </span>
                  </div>
                  {hud.bonusObjective && (
                    <div className="flex items-center justify-between text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Award
                          className={`h-4 w-4 ${
                            hud.bonusObjective.achieved ? 'text-emerald-300' : 'text-slate-500'
                          }`}
                        />
                        <span className="truncate max-w-[200px]">{hud.bonusObjective.label}</span>
                      </span>
                      <span
                        className={`font-semibold ${
                          hud.bonusObjective.achieved ? 'text-emerald-300' : 'text-slate-500'
                        }`}
                      >
                        {hud.bonusObjective.achieved
                          ? `+${Math.round(objectiveBonusScore * animProgress).toLocaleString()}`
                          : 'Missed'}
                      </span>
                    </div>
                  )}
                  <div className="mt-1 flex items-baseline justify-between border-t border-white/10 pt-2">
                    <span className="text-xs font-semibold text-slate-300">Total Score</span>
                    <span
                      className="font-display text-3xl font-bold text-white"
                      aria-label={`Total score ${hud.score.toLocaleString()}`}
                    >
                      {displayedTotal.toLocaleString()}
                    </span>
                  </div>
                  <div className="text-right text-xs text-slate-400">
                    Best {bestDisplayed.toLocaleString()}
                  </div>
                </div>
              ) : (
                <div className="flex items-baseline justify-between px-1">
                  <div className="text-left">
                    <div className="text-[11px] font-medium text-slate-400">Score</div>
                    <div className="font-display text-2xl font-bold text-white">
                      {hud.score.toLocaleString()}
                    </div>
                  </div>
                  {blocksTotal > 0 && (
                    <div className="text-center">
                      <div className="text-[11px] font-medium text-slate-400">Destroyed</div>
                      <div className="font-display text-xl font-bold text-amber-300">
                        {destructionPct}%
                      </div>
                    </div>
                  )}
                  <div className="text-right">
                    <div className="text-[11px] font-medium text-slate-400">Best</div>
                    <div className="font-display text-2xl font-bold text-slate-200">
                      {bestDisplayed.toLocaleString()}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Responsive action buttons: stacked full-width on phone, horizontal row on sm+ */}
            <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-3">
              {hud.phase === 'victory' ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenLevels}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white border border-white/15 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Grid2x2 className="h-4 w-4 text-sky-300" />
                    <span>Levels</span>
                  </button>

                  <button
                    type="button"
                    onClick={onRestart}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white border border-white/15 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Replay</span>
                  </button>

                  <button
                    ref={primaryActionRef}
                    type="button"
                    onClick={onNextLevel}
                    className="font-display flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 px-7 py-2.5 text-base font-bold text-slate-950 border-b-4 border-orange-700 hover:brightness-105 active:translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Play className="h-5 w-5 fill-slate-950" />
                    <span>{hud.levelId < 10 ? 'Next Level' : 'Play Again'}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onOpenLevels}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white border border-white/15 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Grid2x2 className="h-4 w-4 text-sky-300" />
                    <span>Levels</span>
                  </button>

                  <button
                    ref={primaryActionRef}
                    type="button"
                    onClick={onRestart}
                    className="font-display flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 px-7 py-2.5 text-base font-bold text-slate-950 border-b-4 border-orange-700 hover:brightness-105 active:translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="h-5 w-5" />
                    <span>Retry Level</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
