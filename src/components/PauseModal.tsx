import React from 'react';
import { Camera, Home, Maximize2, Minimize2, Play, RotateCcw, Settings2 } from 'lucide-react';
import { BrandMark } from './BrandMark';
import type { CameraMode, GraphicsQuality, HudSnapshot } from '../game/types';

interface PauseModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onCycleCamera: () => void;
  onSetGraphicsQuality: (quality: GraphicsQuality) => void;
  onOpenSaveManager: () => void;
  onToggleFullscreen: () => void;
  onTitle: () => void;
}

function cameraLabel(mode: CameraMode): string {
  if (mode === 'rally') return 'CAM: RALLY';
  if (mode === 'top') return 'CAM: TOP';
  return 'CAM: CHASE';
}

export const PauseModal: React.FC<PauseModalProps> = ({
  hud,
  onResume,
  onRestart,
  onCycleCamera,
  onSetGraphicsQuality,
  onOpenSaveManager,
  onToggleFullscreen,
  onTitle,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#171A21]/35 p-4 backdrop-blur-[2px]">
      <div className="ceramic-card-solid my-auto w-full max-w-sm rounded-3xl p-6">
        <div className="flex items-center gap-3">
          <BrandMark variant="badge" size={40} className="h-10 w-10 shrink-0" />
          <div>
            <div className="text-[10px] font-bold tracking-[0.16em] text-[#5A6170] uppercase">
              {hud.trackName}
            </div>
            <h2 className="font-display mt-0.5 text-3xl font-extrabold leading-none text-[#171A21]">
              PAUSED
            </h2>
          </div>
        </div>

        {/* Inline HIGH / LOW graphics quality switch */}
        <div className="mt-4 flex items-center justify-between rounded-2xl border border-[#171A21]/10 bg-white/75 px-3.5 py-2.5">
          <span className="text-[11px] font-bold tracking-wider text-[#5A6170] uppercase">
            Graphics
          </span>
          <div className="ceramic-well inline-flex rounded-full p-0.5" role="group" aria-label="Graphics quality">
            {(['high', 'low'] as const).map((q) => {
              const active = hud.graphicsQuality === q;
              return (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSetGraphicsQuality(q)}
                  aria-pressed={active}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[10px] font-extrabold uppercase transition-all ${
                    active ? 'bg-[#171A21] text-[#FAF6EE] shadow-sm' : 'text-[#5A6170] hover:text-[#171A21]'
                  }`}
                >
                  {q}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2.5">
          <button
            type="button"
            disabled={hud.contextLost}
            onClick={onResume}
            className="enamel-cta flex cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-3 font-display text-lg font-extrabold disabled:opacity-50"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            {hud.contextLost ? 'RESTORING...' : 'RESUME'}
          </button>
          <button
            type="button"
            onClick={onCycleCamera}
            className="ceramic-btn flex cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 font-display text-base font-bold text-[#171A21]"
          >
            <Camera className="h-4 w-4 text-[#1E4ED8]" aria-hidden="true" />
            {cameraLabel(hud.cameraMode)}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenSaveManager}
              className="ceramic-btn flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-3 py-2 text-xs font-bold text-[#171A21]"
            >
              <Settings2 className="h-3.5 w-3.5 text-[#5A6170]" aria-hidden="true" />
              Records
            </button>
            {hud.fullscreenSupported ? (
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="ceramic-btn flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-3 py-2 text-xs font-bold text-[#171A21]"
              >
                {hud.isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5 text-[#1E4ED8]" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 text-[#1E4ED8]" aria-hidden="true" />
                )}
                {hud.isFullscreen ? 'Exit Full' : 'Fullscreen'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onRestart}
                className="ceramic-btn flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#F2B705] px-3 py-2 text-xs font-extrabold text-[#171A21]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Restart
              </button>
            )}
          </div>
          {hud.fullscreenSupported && (
            <button
              type="button"
              onClick={onRestart}
              className="ceramic-btn flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#F2B705] px-4 py-2.5 font-display text-base font-bold text-[#171A21]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              RESTART
            </button>
          )}
          <button
            type="button"
            onClick={onTitle}
            className="ceramic-btn flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#ECE5D6] px-4 py-2.5 font-display text-base font-bold text-[#171A21]"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            TITLE
          </button>
        </div>
      </div>
    </div>
  );
};
