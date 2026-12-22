import { Camera, ExternalLink, Lock, Volume2 } from 'lucide-react';
import type { DiscoveredApp, ScreenshotPayload } from '../types';
import { AnimatedNumber } from './AnimatedNumber';
import { HudPanel } from './HudPanel';

interface QuickActionsPanelProps {
  apps: DiscoveredApp[];
  volume: number;
  latestScreenshot: ScreenshotPayload | null;
  onOpenApp: (name: string) => void;
  onLockScreen: () => void;
  onTakeScreenshot: () => void;
  onViewScreenshot: () => void;
  onVolumeChange: (level: number) => void;
  delayMs?: number;
}

export function QuickActionsPanel({
  apps,
  volume,
  latestScreenshot,
  onOpenApp,
  onLockScreen,
  onTakeScreenshot,
  onViewScreenshot,
  onVolumeChange,
  delayMs = 110,
}: QuickActionsPanelProps) {
  const quickApps = apps.slice(0, 6);

  return (
    <HudPanel
      title="Quick Actions"
      subtitle={`${apps.length} app(s) indexed`}
      delayMs={delayMs}
      bodyClassName="space-y-3"
    >
      {/* Core OS buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onLockScreen}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold uppercase tracking-wider rounded-[2px] border border-amber-500/45 bg-amber-500/12 text-amber-200 hover:bg-amber-500/22 transition-colors cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5" />
          Lock PC
        </button>
        <button
          type="button"
          onClick={onTakeScreenshot}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold uppercase tracking-wider rounded-[2px] border border-cyan-400/50 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/26 transition-colors cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5" />
          Screenshot
        </button>
      </div>

      {/* Volume control */}
      <div className="pt-1 border-t border-cyan-500/15">
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-300 mb-1.5">
          <span className="inline-flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
            VOLUME
          </span>
          <AnimatedNumber value={volume} decimals={0} suffix="%" className="text-cyan-200" />
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={volume}
          onChange={(e) => onVolumeChange(Number(e.target.value))}
          aria-label="System volume"
          className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-full"
        />
      </div>

      {/* Discovered apps */}
      <div className="pt-1 border-t border-cyan-500/15">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-slate-400 mb-2">
          Start Menu Apps
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {quickApps.map((app) => (
            <button
              key={app.name}
              type="button"
              onClick={() => onOpenApp(app.name)}
              className="flex items-center justify-between gap-1 px-2.5 py-1.5 text-[11px] text-slate-200 bg-slate-900/75 border border-cyan-500/22 rounded-[2px] hover:border-cyan-400/55 hover:text-cyan-100 transition-colors cursor-pointer truncate"
            >
              <span className="truncate">{app.name}</span>
              <ExternalLink className="w-3 h-3 text-cyan-400/70 shrink-0" />
            </button>
          ))}
        </div>
      </div>

      {latestScreenshot && (
        <button
          type="button"
          onClick={onViewScreenshot}
          className="w-full text-[11px] font-mono text-cyan-300 hover:text-cyan-100 border border-cyan-500/30 bg-slate-950/70 rounded-[2px] py-1.5 cursor-pointer transition-colors"
        >
          View Latest Screenshot (
          {new Date(latestScreenshot.capturedAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
          )
        </button>
      )}
    </HudPanel>
  );
}
