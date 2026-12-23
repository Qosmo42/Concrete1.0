import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Hand,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import type { CameraStatus, GestureKind } from '../game/types';

interface WebcamPreviewProps {
  status: CameraStatus;
  errorMessage: string;
  gesture: GestureKind;
  hasHand: boolean;
  isPulling?: boolean;
  showOverlay: boolean;
  onAttach: (video: HTMLVideoElement | null, overlay: HTMLCanvasElement | null) => void;
  onRetryCamera: () => void;
  onDisableCamera: () => void;
  onToggleOverlay: () => void;
}

const GESTURE_LABELS: Record<GestureKind, string> = {
  none: 'Show hand',
  point: 'Point to aim',
  pinch: 'Pinching',
  pull: 'Pulling back',
  open_palm: 'Open palm · Reset',
};

export function WebcamPreview({
  status,
  errorMessage,
  gesture,
  hasHand,
  isPulling = false,
  showOverlay,
  onAttach,
  onRetryCamera,
  onDisableCamera,
  onToggleOverlay,
}: WebcamPreviewProps) {
  const isLoading = status === 'requesting' || status === 'loading_model';
  const canDisableCamera = status === 'active' || isLoading;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [collapsed, setCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  useEffect(() => {
    onAttach(videoRef.current, canvasRef.current);
    return () => {
      onAttach(null, null);
    };
  }, [onAttach]);

  const isPinchActive = status === 'active' && hasHand && gesture === 'pinch' && !isPulling;
  const isPullActive = status === 'active' && hasHand && (gesture === 'pull' || isPulling);
  const isPalmActive = status === 'active' && hasHand && gesture === 'open_palm';

  return (
    <>
      {collapsed && (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className={`pointer-events-auto flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-950/84 px-3 py-2 text-xs font-semibold text-white shadow-lg border hover:bg-slate-800/90 transition-colors cursor-pointer whitespace-nowrap backdrop-blur-sm ${
            status === 'active' ? 'border-emerald-400/45' : 'border-white/15'
          }`}
          aria-label={
            status === 'active'
              ? 'Show webcam preview (hand tracking active)'
              : isLoading
                ? 'Show webcam preview (starting camera)'
                : 'Show webcam preview'
          }
        >
          {status === 'active' ? (
            <Hand className="h-4 w-4 text-emerald-300 shrink-0" />
          ) : isLoading ? (
            <Loader2 className="h-4 w-4 text-sky-300 animate-spin shrink-0" />
          ) : (
            <Camera className="h-4 w-4 text-sky-300 shrink-0" />
          )}
          <span>Hand Cam</span>
          {status === 'active' && (
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                hasHand
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]'
                  : 'bg-emerald-500/75'
              }`}
              aria-hidden="true"
            />
          )}
          <ChevronUp className="h-3.5 w-3.5 text-slate-300 shrink-0 sm:rotate-0 rotate-180" />
        </button>
      )}

      {/* Keep video & canvas mounted while collapsed so tracking never pauses or disconnects */}
      <div
        aria-hidden={collapsed}
        inert={collapsed}
        className={
          collapsed
            ? 'pointer-events-none fixed -left-[9999px] top-0 w-52 h-40 opacity-0 overflow-hidden'
            : 'pointer-events-auto w-52 sm:w-56 overflow-hidden rounded-2xl bg-slate-950/86 text-white shadow-2xl border border-white/15 backdrop-blur-sm'
        }
      >
        {/* Header row with status & camera controls */}
        <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-slate-900/90 border-b border-white/10">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-100">
            {status === 'active' ? (
              <Hand className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
            ) : isLoading ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-300" />
            ) : (
              <CameraOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            )}
            <span className="truncate">
              {status === 'active'
                ? hasHand
                  ? GESTURE_LABELS[gesture]
                  : 'No hand seen'
                : status === 'loading_model'
                  ? 'Loading tracker'
                  : status === 'requesting'
                    ? 'Allow camera'
                    : status === 'denied'
                      ? 'Cam blocked'
                      : status === 'unavailable'
                        ? 'No camera'
                        : status === 'error'
                          ? 'Tracker error'
                          : 'Camera off'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            {status === 'active' && (
              <button
                type="button"
                onClick={onToggleOverlay}
                tabIndex={collapsed ? -1 : undefined}
                className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  showOverlay
                    ? 'text-sky-300 hover:bg-white/10'
                    : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
                aria-label={showOverlay ? 'Hide hand skeleton overlay' : 'Show hand skeleton overlay'}
                title={showOverlay ? 'Hide skeleton' : 'Show skeleton'}
              >
                {showOverlay ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
            )}

            {canDisableCamera && (
              <button
                type="button"
                onClick={onDisableCamera}
                tabIndex={collapsed ? -1 : undefined}
                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-300 hover:bg-rose-500/20 hover:text-rose-200 transition-colors cursor-pointer"
                aria-label={isLoading ? 'Cancel camera setup' : 'Turn off camera'}
                title={isLoading ? 'Cancel' : 'Turn off camera'}
              >
                {isLoading ? <X className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => setCollapsed(true)}
              tabIndex={collapsed ? -1 : undefined}
              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              aria-label="Hide webcam preview"
              title="Minimize"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Mirrored video + live MediaPipe landmarks canvas */}
        <div className="relative h-32 sm:h-36 w-full bg-slate-900">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover -scale-x-100 transition-opacity duration-200 ${
              status === 'active' || status === 'loading_model' ? 'opacity-100' : 'opacity-20'
            }`}
          />
          <canvas
            ref={canvasRef}
            width={240}
            height={180}
            className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-150 ${
              showOverlay ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {status !== 'active' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center bg-slate-950/72">
              {isLoading ? (
                <>
                  <span className="text-[11px] font-medium text-sky-200 leading-snug">
                    {status === 'requesting'
                      ? 'Allow camera access to aim with your hand'
                      : 'Preparing hand tracking...'}
                  </span>
                  <button
                    type="button"
                    onClick={onDisableCamera}
                    tabIndex={collapsed ? -1 : undefined}
                    className="flex min-h-[32px] items-center gap-1 rounded-lg bg-slate-800 px-3 py-1 text-[11px] font-semibold text-slate-200 border border-white/15 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <X className="h-3 w-3" />
                    <span>Cancel</span>
                  </button>
                </>
              ) : (
                <>
                  <span className="text-[11px] leading-snug text-slate-200">
                    {errorMessage || 'Camera off — mouse & touch active'}
                  </span>
                  <button
                    type="button"
                    onClick={onRetryCamera}
                    tabIndex={collapsed ? -1 : undefined}
                    className="flex min-h-[34px] items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1 text-[11px] font-semibold text-white hover:bg-sky-400 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Enable Camera</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Live gesture highlight legend */}
        <div className="flex items-center justify-between px-2.5 py-1.5 text-[10px] font-semibold bg-slate-900/90 border-t border-white/10">
          <span className={isPinchActive ? 'text-amber-300' : 'text-slate-400'}>
            Pinch: Grab
          </span>
          <span aria-hidden="true" className="text-white/20">
            ·
          </span>
          <span className={isPullActive ? 'text-emerald-300' : 'text-slate-400'}>
            Pull: Aim
          </span>
          <span aria-hidden="true" className="text-white/20">
            ·
          </span>
          <span className={isPalmActive ? 'text-sky-300' : 'text-slate-400'}>
            Palm: Reset
          </span>
        </div>
      </div>
    </>
  );
}
