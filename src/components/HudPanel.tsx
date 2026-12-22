import type { ReactNode } from 'react';

interface HudPanelProps {
  title: string;
  subtitle?: string;
  rightSlot?: ReactNode;
  accent?: 'cyan' | 'amber';
  delayMs?: number;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

export function HudPanel({
  title,
  subtitle,
  rightSlot,
  accent = 'cyan',
  delayMs = 0,
  className = '',
  bodyClassName = '',
  children,
}: HudPanelProps) {
  const isAmber = accent === 'amber';
  const bracketColor = isAmber ? 'border-amber-400' : 'border-cyan-400';
  const panelClass = isAmber ? 'hud-panel-amber' : 'hud-panel';
  const titleColor = isAmber ? 'text-amber-300' : 'text-cyan-300';

  return (
    <section
      className={`relative rounded-[2px] hud-enter ${panelClass} ${className}`}
      style={{ animationDelay: `${delayMs}ms` }}
    >
      {/* Corner brackets */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -top-[1px] -left-[1px] h-3 w-3 border-t-2 border-l-2 ${bracketColor}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -top-[1px] -right-[1px] h-3 w-3 border-t-2 border-r-2 ${bracketColor}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-[1px] -left-[1px] h-3 w-3 border-b-2 border-l-2 ${bracketColor}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-[1px] -right-[1px] h-3 w-3 border-b-2 border-r-2 ${bracketColor}`}
      />

      <header
        className={`flex items-center justify-between gap-3 px-4 py-2.5 border-b ${
          isAmber ? 'border-amber-500/25' : 'border-cyan-500/18'
        }`}
      >
        <div className="min-w-0">
          <h2
            className={`font-[var(--font-display)] text-[11px] font-semibold tracking-[0.16em] uppercase truncate ${titleColor}`}
          >
            {title}
          </h2>
          {subtitle && (
            <p className="text-[11px] text-slate-400 truncate mt-0.5">{subtitle}</p>
          )}
        </div>
        {rightSlot && <div className="shrink-0 flex items-center gap-2">{rightSlot}</div>}
      </header>

      <div className={`p-4 ${bodyClassName}`}>{children}</div>
    </section>
  );
}
