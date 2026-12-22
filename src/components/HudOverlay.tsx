import React, { useEffect, useMemo, useRef } from 'react';
import {
  AlertTriangle,
  Camera,
  Maximize2,
  Minimize2,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import type { TouchInputState } from '../game/engine';
import { formatDelta, formatTime } from '../game/storage';
import { getTrack, toMinimapPoint } from '../game/tracks';
import { TOKENS, TRACK_SWATCHES } from '../theme/tokens';
import type { CameraMode, HudSnapshot, PopupNotice } from '../game/types';

interface HudOverlayProps {
  hud: HudSnapshot;
  isTouchDevice: boolean;
  onPause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onToggleFullscreen: () => void;
  onTouchInput: (partial: Partial<TouchInputState>) => void;
}

function ordinal(n: number): string {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n}TH`;
}

function cameraLabel(mode: CameraMode, compact = false): string {
  if (mode === 'rally') return compact ? 'RALLY' : 'CAM: RALLY';
  if (mode === 'top') return compact ? 'TOP' : 'CAM: TOP';
  return compact ? 'CHASE' : 'CAM: CHASE';
}

function popupClasses(tone: PopupNotice['tone']): string {
  if (tone === 'green') return 'bg-[#1C9B68] text-[#FAF6EE] border-[#157A52]';
  if (tone === 'red') return 'bg-[#E6392E] text-[#FAF6EE] border-[#B8271E]';
  if (tone === 'gold') return 'bg-[#F2B705] text-[#171A21] border-[#C99600]';
  if (tone === 'orange') return 'bg-[#F26B1D] text-[#FAF6EE] border-[#C8500E]';
  return 'bg-[#FAF6EE] text-[#171A21] border-[#171A21]/15';
}

// Precompute radial tick marks for semicircular analog speedometer
const SPEED_TICKS = Array.from({ length: 11 }, (_, i) => {
  const frac = i / 10;
  const angleRad = Math.PI - frac * Math.PI;
  const cx = 64;
  const cy = 58;
  const rOuter = 49;
  const rInner = i % 2 === 0 ? 41 : 44;
  return {
    x1: cx + Math.cos(angleRad) * rInner,
    y1: cy - Math.sin(angleRad) * rInner,
    x2: cx + Math.cos(angleRad) * rOuter,
    y2: cy - Math.sin(angleRad) * rOuter,
    redline: i >= 8,
  };
});

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  isTouchDevice,
  onPause,
  onRestart,
  onToggleMute,
  onCycleCamera,
  onToggleFullscreen,
  onTouchInput,
}) => {
  const activePointersRef = useRef<Partial<Record<keyof TouchInputState, number>>>({});
  const track = useMemo(() => getTrack(hud.trackId), [hud.trackId]);
  const swatch = TRACK_SWATCHES[hud.trackId];

  const speedPct = Math.min(1, hud.speedKmh / 260);
  const needleAngleDeg = -90 + speedPct * 180;
  const gaugeRadius = 46;
  const gaugeCirc = Math.PI * gaugeRadius;
  const gaugeOffset = gaugeCirc * (1 - speedPct);

  const chargePct = hud.boosting ? 100 : Math.round(hud.driftChargeRatio * 100);

  const tierLabel =
    hud.driftTier === 3
      ? 'ULTRA MAX'
      : hud.driftTier === 2
      ? 'SUPER T2'
      : hud.driftTier === 1
      ? 'CHARGE T1'
      : hud.boosting
      ? `BOOST T${hud.boostActiveTier}`
      : 'BOOST';

  const seg1Fill = hud.boosting ? 100 : Math.min(100, (hud.driftChargeRatio / 0.25) * 100);
  const seg2Fill = hud.boosting
    ? 100
    : Math.max(0, Math.min(100, ((hud.driftChargeRatio - 0.25) / 0.35) * 100));
  const seg3Fill = hud.boosting
    ? 100
    : Math.max(0, Math.min(100, ((hud.driftChargeRatio - 0.6) / 0.4) * 100));

  useEffect(() => {
    const activeMap = activePointersRef.current;
    return () => {
      const keys = Object.keys(activeMap) as Array<keyof TouchInputState>;
      if (keys.length > 0) {
        const reset: Partial<TouchInputState> = {};
        for (const k of keys) {
          reset[k] = false;
          delete activeMap[k];
        }
        onTouchInput(reset);
      }
    };
  }, [onTouchInput]);

  useEffect(() => {
    if (isTouchDevice) return;
    const activeMap = activePointersRef.current;
    const keys = Object.keys(activeMap) as Array<keyof TouchInputState>;
    if (keys.length > 0) {
      const reset: Partial<TouchInputState> = {};
      for (const k of keys) {
        reset[k] = false;
        delete activeMap[k];
      }
      onTouchInput(reset);
    }
  }, [isTouchDevice, onTouchInput]);

  const releaseTouch = (key: keyof TouchInputState, pointerId?: number) => {
    const currentId = activePointersRef.current[key];
    if (pointerId !== undefined && currentId !== undefined && currentId !== pointerId) {
      return;
    }
    delete activePointersRef.current[key];
    onTouchInput({ [key]: false });
  };

  const bindTouch = (key: keyof TouchInputState) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      activePointersRef.current[key] = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Fallback if synthetic pointer event cannot be captured
      }
      onTouchInput({ [key]: true });
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (activePointersRef.current[key] !== e.pointerId) return;
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        releaseTouch(key, e.pointerId);
      }
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release failures
      }
      releaseTouch(key, e.pointerId);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      releaseTouch(key, e.pointerId);
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
      releaseTouch(key, e.pointerId);
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between pt-[max(0.625rem,env(safe-area-inset-top))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(0.625rem,env(safe-area-inset-bottom))] pl-[max(0.625rem,env(safe-area-inset-left))] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pr-[max(1rem,env(safe-area-inset-right))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))]">
      {/* Top perimeter row */}
      <div className="flex items-start justify-between gap-1.5 sm:gap-2">
        {/* Top-Left: Frosted ceramic split pill (Emblem, POS, LAP, TIME) */}
        <div className="ceramic-card flex items-center gap-2 rounded-full px-3 py-1.5 sm:gap-3.5 sm:px-4 sm:py-2">
          <div className="hidden border-r border-[#171A21]/12 pr-3 sm:flex sm:items-center">
            <BrandMark variant="badge" size={28} className="h-7 w-7 shrink-0" />
          </div>
          {hud.mode === 'race' && (
            <div className="border-r border-[#171A21]/12 pr-2 sm:pr-4">
              <div className="text-[8px] font-bold tracking-[0.14em] text-[#5A6170] uppercase sm:text-[9px]">
                Pos
              </div>
              <div className="font-display flex items-baseline gap-0.5 leading-none">
                <span className="text-base font-extrabold text-[#171A21] sm:text-2xl">
                  {ordinal(hud.position)}
                </span>
                <span className="text-[9px] font-bold text-[#5A6170] sm:text-xs">/{hud.totalCars}</span>
              </div>
            </div>
          )}

          <div className="border-r border-[#171A21]/12 pr-2 sm:pr-4">
            <div className="text-[8px] font-bold tracking-[0.14em] text-[#5A6170] uppercase sm:text-[9px]">
              Lap
            </div>
            <div className="font-display flex items-baseline gap-0.5 leading-none">
              <span className="text-base font-extrabold text-[#171A21] sm:text-2xl">{hud.lap}</span>
              <span className="text-[9px] font-bold text-[#5A6170] sm:text-xs">/{hud.totalLaps}</span>
            </div>
          </div>

          <div className="pr-0.5">
            <div className="flex items-center gap-1.5 text-[8px] font-bold tracking-[0.14em] text-[#5A6170] uppercase sm:text-[9px]">
              <span>{hud.mode === 'timetrial' ? 'Lap' : 'Time'}</span>
              {hud.mode === 'timetrial' && hud.hasGhost && (
                <span className="rounded-full bg-[#1E4ED8]/12 px-1.5 py-0.2 text-[#1E4ED8]">Ghost</span>
              )}
              <span className="hidden text-[#5A6170]/80 sm:inline">
                · PB <span className="font-mono-tab text-[#171A21]">{formatTime(hud.personalBestLap)}</span>
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono-tab text-sm font-bold leading-none text-[#171A21] sm:text-xl">
                {formatTime(hud.mode === 'timetrial' ? hud.currentLapTime : hud.raceTime)}
              </span>
              {hud.sectorDelta !== null && hud.sectorDeltaTimer > 0 && (
                <span
                  className={`font-mono-tab text-[10px] font-extrabold sm:text-xs ${
                    hud.sectorDelta <= 0 ? 'text-[#1C9B68]' : 'text-[#E6392E]'
                  }`}
                >
                  {formatDelta(hud.sectorDelta)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Top-Right: Rounded ceramic icon pills */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Cycle camera mode, current ${cameraLabel(hud.cameraMode)}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="ceramic-btn flex h-9 cursor-pointer items-center gap-1 rounded-full bg-[#FAF6EE]/92 px-2.5 text-[9px] font-extrabold tracking-wide text-[#171A21] uppercase whitespace-nowrap shrink-0 backdrop-blur-md hover:bg-white sm:h-10 sm:gap-1.5 sm:px-3.5 sm:text-[11px]"
          >
            <Camera className="h-3.5 w-3.5 text-[#1E4ED8]" aria-hidden="true" />
            <span className="sm:hidden">{cameraLabel(hud.cameraMode, true)}</span>
            <span className="hidden sm:inline">{cameraLabel(hud.cameraMode)}</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="ceramic-btn flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#FAF6EE]/92 text-[#171A21] backdrop-blur-md hover:bg-white sm:h-10 sm:w-10"
          >
            {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          {hud.fullscreenSupported && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFullscreen();
              }}
              className="ceramic-btn hidden h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[#FAF6EE]/92 text-[#171A21] backdrop-blur-md hover:bg-white sm:flex"
            >
              {hud.isFullscreen ? (
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Restart race"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="ceramic-btn flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#FAF6EE]/92 text-[#171A21] backdrop-blur-md hover:bg-white sm:h-10 sm:w-10"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause game"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="ceramic-btn flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#F2B705] text-[#171A21] hover:bg-[#f7c52b] sm:h-10 sm:w-10"
          >
            <Pause className="h-4 w-4 fill-current" />
          </button>
        </div>
      </div>

      {/* Transient floating capsules below 3D gantry countdown lights */}
      <div className="pointer-events-none fixed inset-x-0 top-[35%] flex flex-col items-center gap-2 px-4 sm:top-[34%]">
        {hud.webglError && (
          <div className="ceramic-card flex max-w-md items-center gap-2 rounded-2xl border-[#E6392E] bg-[#E6392E] px-4 py-2.5 text-xs font-bold text-[#FAF6EE]">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{hud.webglError}</span>
          </div>
        )}
        {hud.phase === 'countdown' && (
          <div
            key={`cd-${hud.countdownValue}`}
            className="animate-capsule-pop flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#FAF6EE]/80 bg-[#171A21]/92 font-display text-5xl font-extrabold leading-none text-[#F2B705] shadow-[0_14px_34px_rgba(23,26,33,0.38)] backdrop-blur-md sm:h-24 sm:w-24 sm:text-6xl"
          >
            {hud.countdownValue > 0 ? hud.countdownValue : 'GO!'}
          </div>
        )}
        {hud.phase === 'racing' && hud.wrongWay && (
          <div className="animate-capsule-pop rounded-full border border-[#B8271E] bg-[#E6392E] px-5 py-1.5 font-display text-xl font-extrabold tracking-wide text-[#FAF6EE] shadow-lg">
            WRONG WAY
          </div>
        )}
        {hud.phase === 'racing' && hud.popup && (
          <div
            key={hud.popup.id}
            className={`animate-capsule-pop rounded-full border px-4 py-1.5 font-display text-base font-extrabold tracking-wide uppercase shadow-[0_10px_24px_-6px_rgba(23,26,33,0.28)] sm:text-lg ${popupClasses(
              hud.popup.tone
            )}`}
          >
            {hud.popup.text}
          </div>
        )}
      </div>

      {/* Bottom perimeter instruments */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: Circular ceramic north-up minimap dial */}
        <div
          className="ceramic-card relative hidden h-28 w-28 items-center justify-center rounded-full p-2 sm:flex sm:h-32 sm:w-32"
          aria-label="Track minimap"
        >
          <div
            className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full border border-[#171A21]/12 shadow-inner"
            style={{ backgroundColor: swatch.minimapBg }}
          >
            <span className="pointer-events-none absolute top-1 text-[7px] font-extrabold text-[#171A21]/45">
              N
            </span>
            <svg viewBox={track.svgViewBox} className="h-[84%] w-[84%]">
              <path
                d={track.svgPath}
                fill="none"
                stroke={swatch.minimapRoad}
                strokeWidth="22"
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity="0.9"
              />
              <path
                d={track.svgPath}
                fill="none"
                stroke={TOKENS.ivory}
                strokeWidth="5"
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray="10 10"
                opacity="0.65"
              />
              {hud.minimapCars.map((c) => {
                const pt = toMinimapPoint(c.x, c.z);
                const rotDeg = (-c.heading * 180) / Math.PI;
                return c.isPlayer ? (
                  <g key={c.id} transform={`translate(${pt.x}, ${pt.y}) rotate(${rotDeg})`}>
                    <polygon
                      points="0,-20 -13,13 0,7 13,13"
                      fill={TOKENS.vermilion}
                      stroke={TOKENS.ivory}
                      strokeWidth="4"
                      strokeLinejoin="round"
                    />
                  </g>
                ) : (
                  <circle
                    key={c.id}
                    cx={pt.x}
                    cy={pt.y}
                    r={c.isGhost ? 10 : 9}
                    fill={c.color}
                    stroke={TOKENS.ivory}
                    strokeWidth="3"
                    opacity={c.isGhost ? 0.72 : 1}
                  />
                );
              })}
            </svg>
          </div>
        </div>

        {/* Transient control hint pill */}
        {!isTouchDevice && hud.hintAlpha > 0.05 && (
          <div
            className="hidden rounded-full bg-[#171A21]/82 px-4 py-1.5 text-center text-[10px] font-semibold tracking-wide text-[#FAF6EE] backdrop-blur-md transition-opacity whitespace-nowrap sm:block"
            style={{ opacity: hud.hintAlpha }}
          >
            WASD / Arrows Drive · Space Drift &amp; Boost · C Camera · R Restart
          </div>
        )}

        {/* Bottom-Right: Semicircular analog speedometer dial + segmented 3-tier boost arc */}
        <div className="ceramic-card ml-auto rounded-3xl px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="relative flex flex-col items-center">
            <svg width="128" height="68" viewBox="0 0 128 68" aria-hidden="true">
              {/* Dial track */}
              <path
                d="M 18 58 A 46 46 0 0 1 110 58"
                fill="none"
                stroke="#DFD6C3"
                strokeWidth="9"
                strokeLinecap="round"
              />
              {/* Active speed sweep */}
              <path
                d="M 18 58 A 46 46 0 0 1 110 58"
                fill="none"
                stroke={hud.boosting ? TOKENS.vermilion : TOKENS.ink}
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={gaugeCirc}
                strokeDashoffset={gaugeOffset}
              />
              {/* Mechanical radial tick marks */}
              {SPEED_TICKS.map((t, idx) => (
                <line
                  key={idx}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.redline ? TOKENS.vermilion : TOKENS.ink}
                  strokeOpacity={t.redline ? 0.9 : 0.3}
                  strokeWidth={idx % 2 === 0 ? 2 : 1.2}
                />
              ))}
              {/* Precision vermilion analog needle */}
              <g transform={`rotate(${needleAngleDeg} 64 58)`}>
                <line
                  x1="64"
                  y1="58"
                  x2="64"
                  y2="20"
                  stroke={TOKENS.vermilion}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle cx="64" cy="58" r="4.5" fill={TOKENS.ink} />
                <circle cx="64" cy="58" r="1.8" fill={TOKENS.ivory} />
              </g>
            </svg>
            <div className="-mt-1 flex items-baseline gap-1.5 leading-none">
              <span className="font-mono-tab text-2xl font-extrabold text-[#171A21] sm:text-3xl">
                {hud.speedKmh}
              </span>
              <span className="text-[9px] font-bold tracking-wider text-[#5A6170] uppercase">
                KM/H
              </span>
              <span className="rounded-full bg-[#171A21] px-1.5 py-0.5 font-mono-tab text-[9px] font-bold text-[#FAF6EE]">
                G{hud.gear}
              </span>
            </div>
          </div>

          {/* Segmented 3-tier boost arc bar (Gold → Tangerine → Electric White-Gold) */}
          <div className="mt-2 w-full min-w-[126px]">
            <div className="mb-1 flex items-center justify-between text-[9px] font-extrabold tracking-[0.12em] uppercase">
              <span
                className={
                  hud.driftTier >= 2 || hud.boosting ? 'text-[#E6392E]' : 'text-[#5A6170]'
                }
              >
                {tierLabel}
              </span>
              <span className="font-mono-tab text-[#171A21]">
                {hud.boosting ? 'BOOST' : `${chargePct}%`}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              <div className="h-2.5 overflow-hidden rounded-full bg-[#DFD6C3] shadow-inner">
                <div
                  className="h-full rounded-full transition-[width] duration-75"
                  style={{
                    width: `${seg1Fill}%`,
                    backgroundColor: TOKENS.gold,
                  }}
                />
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-[#DFD6C3] shadow-inner">
                <div
                  className="h-full rounded-full transition-[width] duration-75"
                  style={{
                    width: `${seg2Fill}%`,
                    backgroundColor: TOKENS.tangerine,
                  }}
                />
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-[#DFD6C3] shadow-inner">
                <div
                  className="h-full rounded-full transition-[width] duration-75"
                  style={{
                    width: `${seg3Fill}%`,
                    background: 'linear-gradient(90deg, #F2B705 0%, #FFFBEB 100%)',
                    boxShadow: seg3Fill > 10 ? '0 0 8px rgba(242,183,5,0.65)' : undefined,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Rounded tactile mobile touch controls */}
      {isTouchDevice && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[max(6rem,calc(env(safe-area-inset-bottom)+5.25rem))] z-20 flex items-end justify-between pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))]">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              aria-label="Steer left"
              className="touch-pad-btn ceramic-card ceramic-btn flex h-14 w-14 items-center justify-center rounded-full text-xl font-bold text-[#171A21]"
              {...bindTouch('left')}
            >
              ◀
            </button>
            <button
              type="button"
              aria-label="Steer right"
              className="touch-pad-btn ceramic-card ceramic-btn flex h-14 w-14 items-center justify-center rounded-full text-xl font-bold text-[#171A21]"
              {...bindTouch('right')}
            >
              ▶
            </button>
          </div>

          <div className="pointer-events-auto flex items-end gap-2">
            <button
              type="button"
              aria-label="Drift"
              className="touch-pad-btn ceramic-btn flex h-14 w-16 items-center justify-center rounded-full bg-[#F2B705] text-xs font-extrabold text-[#171A21] uppercase"
              {...bindTouch('drift')}
            >
              Drift
            </button>
            <button
              type="button"
              aria-label="Brake"
              className="touch-pad-btn ceramic-card ceramic-btn flex h-12 w-12 items-center justify-center rounded-full text-[10px] font-extrabold text-[#171A21] uppercase"
              {...bindTouch('brake')}
            >
              Brk
            </button>
            <button
              type="button"
              aria-label="Gas"
              className="touch-pad-btn enamel-cta flex h-16 w-16 items-center justify-center rounded-full text-xs font-extrabold uppercase"
              {...bindTouch('throttle')}
            >
              Gas
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
