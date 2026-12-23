import { useCountdown } from '../../../hooks/useCountdown';

export function Countdown({ targetDate }) {
  const { days, hours, minutes, seconds, isExpired } = useCountdown(targetDate);

  if (isExpired) {
    return (
      <div className="inline-flex items-center rounded-full border border-secondary/40 bg-secondary/10 px-4 py-1.5 text-sm font-medium text-secondary">
        Symposium is Live
      </div>
    );
  }

  const units = [
    { label: 'Days', value: days },
    { label: 'Hours', value: hours },
    { label: 'Minutes', value: minutes },
    { label: 'Seconds', value: seconds },
  ];

  return (
    <div className="grid grid-cols-4 gap-3 sm:gap-4" aria-label="Countdown to event">
      {units.map((unit) => (
        <div
          key={unit.label}
          className="flex flex-col items-center rounded-card border border-border bg-surface/85 px-3 py-3 backdrop-blur-md sm:px-5 sm:py-4"
        >
          <span className="font-heading text-2xl font-bold tabular-nums text-accent sm:text-3xl">
            {String(unit.value).padStart(2, '0')}
          </span>
          <span className="mt-1 text-[11px] font-medium uppercase tracking-wider text-text-muted">
            {unit.label}
          </span>
        </div>
      ))}
    </div>
  );
}
