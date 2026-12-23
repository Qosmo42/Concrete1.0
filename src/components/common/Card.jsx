import { cn } from '../../utils/cn';

export function Card({ children, className = '', hover = false, ...props }) {
  return (
    <div
      className={cn(
        'rounded-card border border-border bg-surface/90 p-6 shadow-soft backdrop-blur-sm',
        hover && 'transition-all duration-300 hover:-translate-y-1 hover:border-accent/40',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
