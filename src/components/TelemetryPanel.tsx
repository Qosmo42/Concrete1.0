import type { SystemStats } from '../types';
import { AnimatedNumber } from './AnimatedNumber';
import { HudPanel } from './HudPanel';

interface TelemetryPanelProps {
  stats: SystemStats | null;
  history: Array<{ t: number; cpu: number; ram: number; net: number }>;
  delayMs?: number;
}

function MiniSparkline({
  values,
  max,
  color,
}: {
  values: number[];
  max: number;
  color: string;
}) {
  if (values.length < 2) {
    return <div className="h-8 w-full border-b border-cyan-500/15" />;
  }
  const w = 220;
  const h = 32;
  const denom = Math.max(1, max);
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - Math.min(1, Math.max(0, v / denom)) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const fillPts = `0,${h} ${pts} ${w},${h}`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full h-8">
      <polygon points={fillPts} fill={color} fillOpacity="0.12" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function BarGauge({ percent, colorClass }: { percent: number; colorClass: string }) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="h-1.5 w-full bg-slate-900/90 overflow-hidden rounded-[1px]">
      <div
        className={`h-full transition-all duration-500 ease-out ${colorClass}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

export function TelemetryPanel({ stats, history, delayMs = 60 }: TelemetryPanelProps) {
  const cpuHist = history.map((p) => p.cpu);
  const ramHist = history.map((p) => p.ram);
  const netHist = history.map((p) => p.net);
  const maxNet = Math.max(10, ...netHist);

  return (
    <HudPanel
      title="System Telemetry"
      subtitle={stats ? `${stats.hostname} · ${stats.cpuCores} cores · up ${formatUptime(stats.uptimeSeconds)}` : 'Sampling hardware…'}
      delayMs={delayMs}
    >
      {!stats ? (
        <div className="space-y-3 animate-pulse">
          <div className="h-12 bg-slate-800/60 rounded-[2px]" />
          <div className="h-12 bg-slate-800/60 rounded-[2px]" />
          <div className="h-12 bg-slate-800/60 rounded-[2px]" />
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* CPU */}
          <div>
            <div className="flex items-baseline justify-between mb-1">
              <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-slate-400">
                CPU Load{stats.cpuTemp ? ` · ${stats.cpuTemp}°C` : ''}
              </span>
              <span className="text-lg font-semibold text-cyan-200 leading-none">
                <AnimatedNumber value={stats.cpuLoad} decimals={1} suffix="%" />
              </span>
            </div>
            <MiniSparkline values={cpuHist} max={100} color="#22d3ee" />
          </div>

          {/* RAM */}
          <div>
            <div className="flex items-baseline justify-between mb-1">
              <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-slate-400">
                Memory ({stats.ramUsedGb.toFixed(1)}/{stats.ramTotalGb.toFixed(0)} GB)
              </span>
              <span className="text-lg font-semibold text-amber-200 leading-none">
                <AnimatedNumber value={stats.ramPercent} decimals={1} suffix="%" />
              </span>
            </div>
            <MiniSparkline values={ramHist} max={100} color="#f59e0b" />
          </div>

          {/* Disk & Battery */}
          <div className="grid grid-cols-2 gap-3 pt-1 border-t border-cyan-500/15">
            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-slate-400">Disk</span>
                <span className="text-xs font-semibold text-slate-200">
                  <AnimatedNumber value={stats.diskPercent} decimals={0} suffix="%" />
                </span>
              </div>
              <BarGauge percent={stats.diskPercent} colorClass="bg-cyan-400" />
              <div className="mt-1 text-[10px] font-mono text-slate-500 tabular-nums">
                {stats.diskUsedGb.toFixed(0)} / {stats.diskTotalGb.toFixed(0)} GB
              </div>
            </div>

            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-slate-400">
                  Battery{stats.batteryCharging ? ' · AC' : ''}
                </span>
                <span className="text-xs font-semibold text-emerald-300">
                  {stats.batteryPercent !== null ? (
                    <AnimatedNumber value={stats.batteryPercent} decimals={0} suffix="%" />
                  ) : (
                    <span className="font-mono text-slate-400">AC</span>
                  )}
                </span>
              </div>
              <BarGauge
                percent={stats.batteryPercent ?? 100}
                colorClass={
                  stats.batteryPercent !== null && stats.batteryPercent < 20
                    ? 'bg-rose-500'
                    : 'bg-emerald-400'
                }
              />
              <div className="mt-1 text-[10px] font-mono text-slate-500">
                {stats.batteryCharging ? 'Charging' : stats.batteryPercent === null ? 'Desktop power' : 'On battery'}
              </div>
            </div>
          </div>

          {/* Network */}
          <div className="pt-1 border-t border-cyan-500/15">
            <div className="flex items-baseline justify-between mb-1 text-[11px] font-mono">
              <span className="uppercase tracking-[0.12em] text-slate-400">Network</span>
              <span className="text-cyan-200 tabular-nums">
                ↓ <AnimatedNumber value={stats.netDownMbps} decimals={1} /> · ↑{' '}
                <AnimatedNumber value={stats.netUpMbps} decimals={1} /> Mbps
              </span>
            </div>
            <MiniSparkline values={netHist} max={maxNet} color="#34d399" />
          </div>
        </div>
      )}
    </HudPanel>
  );
}
