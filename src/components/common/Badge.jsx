import { cn } from '../../utils/cn';

const TONES = {
  accent: 'bg-accent/15 text-accent border-accent/30',
  secondary: 'bg-secondary/15 text-secondary border-secondary/30',
  neutral: 'bg-elevated text-text-muted border-border',
};

export function Badge({ children, tone = 'neutral', className = '' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-medium',
        TONES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
