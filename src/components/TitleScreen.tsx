import React from 'react';
import {
  Camera,
  Flag,
  Maximize2,
  Minimize2,
  Palette,
  Play,
  Settings2,
  Timer,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { PLAYER_LIVERIES } from '../game/liveries';
import { formatTime } from '../game/storage';
import { TRACKS } from '../game/tracks';
import { TRACK_SWATCHES } from '../theme/tokens';
import type { CameraMode, GraphicsQuality, HudSnapshot, RaceMode, TrackId } from '../game/types';

interface TitleScreenProps {
  hud: HudSnapshot;
  onSelectMode: (mode: RaceMode) => void;
  onSelectTrack: (trackId: TrackId) => void;
  onSelectLivery: (liveryId: string) => void;
  onSetCameraMode: (mode: CameraMode) => void;
  onSetGraphicsQuality: (quality: GraphicsQuality) => void;
  onOpenSaveManager: () => void;
  onToggleFullscreen: () => void;
  onStartRace: () => void;
}

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string }> = [
  { id: 'chase', label: 'CHASE' },
  { id: 'rally', label: 'RALLY' },
  { id: 'top', label: 'TOP' },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hud,
  onSelectMode,
  onSelectTrack,
  onSelectLivery,
  onSetCameraMode,
  onSetGraphicsQuality,
  onOpenSaveManager,
  onToggleFullscreen,
  onStartRace,
}) => {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
      }}
    >
      {/* Top editorial brand lockup floating cleanly over sunlit 3D demo */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <div className="pointer-events-auto ceramic-card rounded-3xl px-3.5 py-2 sm:px-5 sm:py-3">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <BrandMark
              variant="badge"
              size={48}
              className="h-9 w-9 shrink-0 drop-shadow-[0_6px_14px_rgba(230,57,46,0.36)] sm:h-12 sm:w-12"
            />
            <div>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="font-display text-xl font-extrabold leading-none tracking-tight text-[#171A21] sm:text-4xl">
                  APEX DROP
                </h1>
                <span className="rounded-full bg-[#E6392E] px-2 py-0.5 font-display text-[11px] font-extrabold leading-none text-[#FAF6EE] shadow-[0_2px_8px_rgba(230,57,46,0.38)] sm:text-sm">
                  3D
                </span>
              </div>
              <p className="mt-0.5 text-[9px] font-bold tracking-[0.14em] text-[#5A6170] uppercase sm:mt-1 sm:text-[11px]">
                Die-Cast Studio Grand Prix
              </p>
            </div>
          </div>
        </div>

        {/* Top-right compact ceramic utility pills */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenSaveManager}
            aria-label="Records and settings"
            className="ceramic-card ceramic-btn inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11px] font-bold text-[#171A21]/85 hover:text-[#171A21]"
          >
            <Settings2 className="h-3.5 w-3.5 text-[#171A21]" aria-hidden="true" />
            <span className="hidden sm:inline">Records</span>
          </button>
          {hud.fullscreenSupported && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={hud.isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="ceramic-card ceramic-btn inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#171A21]/85 hover:text-[#171A21]"
            >
              {hud.isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5 text-[#1E4ED8]" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5 text-[#1E4ED8]" aria-hidden="true" />
              )}
            </button>
          )}
          <a
            href="?brand=1"
            aria-label="Open brand assets preview"
            className="ceramic-card ceramic-btn inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[11px] font-bold text-[#171A21]/85 hover:text-[#171A21]"
          >
            <Palette className="h-3.5 w-3.5 text-[#E6392E]" aria-hidden="true" />
            <span className="hidden sm:inline">Brand</span>
          </a>
        </div>
      </div>

      {/* Bottom frosted ceramic setup dock keeping center stage wide open */}
      <div className="flex flex-col items-center gap-2">
        <div className="flex w-full max-w-[1040px] flex-col items-stretch gap-2.5 lg:flex-row lg:items-stretch lg:justify-center">
          <div className="pointer-events-auto ceramic-card rounded-3xl p-2.5 sm:p-3.5 lg:flex-1">
            {/* Row 1: Mode segmented pill + Camera pill + Graphics pill + Enamel paint chips */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#171A21]/10 pb-2.5">
              {/* Mode switcher */}
              <div
                className="ceramic-well inline-flex items-center rounded-full p-0.5"
                role="group"
                aria-label="Game mode"
              >
                <button
                  type="button"
                  onClick={() => onSelectMode('race')}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 transition-all ${
                    hud.mode === 'race'
                      ? 'bg-[#171A21] text-[#FAF6EE] shadow-sm'
                      : 'text-[#5A6170] hover:text-[#171A21]'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  Quick Race
                </button>
                <button
                  type="button"
                  onClick={() => onSelectMode('timetrial')}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 transition-all ${
                    hud.mode === 'timetrial'
                      ? 'bg-[#171A21] text-[#FAF6EE] shadow-sm'
                      : 'text-[#5A6170] hover:text-[#171A21]'
                  }`}
                >
                  <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                  Time Trial
                </button>
              </div>

              {/* Camera pill */}
              <div
                className="ceramic-well inline-flex items-center gap-0.5 rounded-full p-0.5"
                role="group"
                aria-label="Default camera mode"
              >
                <Camera className="ml-2 mr-1 h-3.5 w-3.5 text-[#5A6170]" aria-hidden="true" />
                {CAMERA_OPTIONS.map((cam) => {
                  const active = hud.cameraMode === cam.id;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => onSetCameraMode(cam.id)}
                      aria-pressed={active}
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide uppercase transition-all ${
                        active
                          ? 'bg-[#1E4ED8] text-[#FAF6EE] shadow-sm'
                          : 'text-[#5A6170] hover:text-[#171A21]'
                      }`}
                    >
                      {cam.label}
                    </button>
                  );
                })}
              </div>

              {/* Graphics HIGH/LOW pill */}
              <div
                className="ceramic-well hidden items-center rounded-full p-0.5 sm:inline-flex"
                role="group"
                aria-label="Graphics quality"
              >
                {(['high', 'low'] as const).map((q) => {
                  const active = hud.graphicsQuality === q;
                  return (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onSetGraphicsQuality(q)}
                      aria-pressed={active}
                      className={`cursor-pointer rounded-full px-2 py-1 text-[9px] font-extrabold uppercase transition-all ${
                        active ? 'bg-[#171A21] text-[#FAF6EE] shadow-sm' : 'text-[#5A6170] hover:text-[#171A21]'
                      }`}
                    >
                      {q}
                    </button>
                  );
                })}
              </div>

              {/* Glossy circular enamel paint swatches */}
              <div className="flex items-center gap-2" role="group" aria-label="Car paint">
                <span className="hidden text-[10px] font-bold tracking-wider text-[#5A6170] uppercase md:inline">
                  Livery
                </span>
                <div className="flex items-center gap-1.5">
                  {PLAYER_LIVERIES.map((liv) => {
                    const selected = hud.selectedLiveryId === liv.id;
                    return (
                      <button
                        key={liv.id}
                        type="button"
                        onClick={() => onSelectLivery(liv.id)}
                        title={liv.name}
                        aria-label={`Select ${liv.name} livery`}
                        aria-pressed={selected}
                        className={`paint-swatch relative h-6 w-6 cursor-pointer rounded-full transition-transform sm:h-7 sm:w-7 ${
                          selected
                            ? 'scale-110 ring-2 ring-[#171A21] ring-offset-2 ring-offset-[#FAF6EE]'
                            : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: liv.body }}
                      >
                        <span
                          className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 opacity-90"
                          style={{ backgroundColor: liv.stripe }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Row 2: 3 Circuit cards with mini SVG loop & palette accent */}
            <div className="mt-2.5 grid grid-cols-3 gap-2 sm:gap-2.5" role="group" aria-label="Select circuit">
              {TRACKS.map((track) => {
                const selected = hud.trackId === track.id;
                const rec = hud.trackRecords[track.id];
                const swatch = TRACK_SWATCHES[track.id];
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => onSelectTrack(track.id)}
                    aria-pressed={selected}
                    className={`group flex cursor-pointer flex-col justify-between rounded-2xl border p-2 text-left transition-all sm:p-2.5 ${
                      selected
                        ? 'border-[#171A21]/30 bg-white shadow-[0_8px_20px_-8px_rgba(23,26,33,0.22),inset_0_1px_0_rgba(255,255,255,0.95)] ring-2 ring-[#E6392E]/85'
                        : 'border-[#171A21]/10 bg-[#ECE5D6]/65 hover:bg-white/85'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="min-w-0">
                        <div className="font-display truncate text-xs font-bold leading-tight text-[#171A21] sm:text-sm">
                          <span className="sm:hidden">{track.name.split(' ')[0]}</span>
                          <span className="hidden sm:inline">{track.name}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[9px] font-semibold text-[#5A6170] sm:text-[10px]">
                          <span className="sm:hidden">{track.difficulty}</span>
                          <span className="hidden sm:inline">
                            {track.region} · {track.difficulty}
                          </span>
                        </div>
                      </div>
                      <span
                        className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full border border-[#171A21]/15"
                        style={{ backgroundColor: swatch.accent }}
                        aria-hidden="true"
                      />
                    </div>

                    {/* Mini SVG track silhouette */}
                    <div
                      className="my-1.5 flex h-9 w-full items-center justify-center rounded-xl border border-[#171A21]/8 sm:h-12"
                      style={{ backgroundColor: swatch.minimapBg }}
                    >
                      <svg viewBox={track.svgViewBox} className="h-full w-full p-1" aria-hidden="true">
                        <path
                          d={track.svgPath}
                          fill="none"
                          stroke={selected ? swatch.accent : '#171A21'}
                          strokeOpacity={selected ? 0.25 : 0.14}
                          strokeWidth="30"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                        />
                        <path
                          d={track.svgPath}
                          fill="none"
                          stroke={selected ? swatch.accent : swatch.minimapRoad}
                          strokeWidth="14"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>

                    <div className="flex items-center justify-between text-[9px] font-bold sm:text-[10px]">
                      <span className="text-[#5A6170] uppercase">Best</span>
                      <span className="font-mono-tab text-[#171A21]">{formatTime(rec?.bestLapTime)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sculpted Vermilion Lacquer primary CTA */}
          <div className="pointer-events-auto flex lg:w-44">
            <button
              type="button"
              data-start="true"
              onClick={onStartRace}
              className="enamel-cta flex w-full cursor-pointer items-center justify-center gap-2 rounded-3xl px-6 py-3 font-display text-2xl font-extrabold tracking-tight lg:flex-col lg:gap-1.5 lg:py-3.5"
            >
              <Play className="h-6 w-6 fill-current lg:h-8 lg:w-8" aria-hidden="true" />
              <span>PLAY RACE</span>
            </button>
          </div>
        </div>

        {/* Clean floating control legend pill */}
        <p className="hidden rounded-full bg-[#171A21]/78 px-4 py-1 text-[11px] font-semibold tracking-wide text-[#FAF6EE]/95 backdrop-blur-md sm:block">
          WASD / Arrows Drive · Space Drift &amp; Boost · Shift Turbo · C Camera · R Restart · P Pause · M Mute{hud.fullscreenSupported ? ' · F Fullscreen' : ''}
        </p>
      </div>
    </div>
  );
};
