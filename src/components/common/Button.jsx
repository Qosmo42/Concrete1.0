import { cn } from '../../utils/cn';

const VARIANTS = {
  primary:
    'bg-accent text-bg font-semibold hover:bg-accent-hover shadow-glow focus-visible:ring-accent',
  secondary:
    'bg-elevated text-text border border-border hover:border-accent/50 hover:text-accent focus-visible:ring-secondary',
  ghost: 'text-text-muted hover:text-text hover:bg-elevated/60 focus-visible:ring-accent',
};

const SIZES = {
  sm: 'px-3.5 py-2 text-sm',
  md: 'px-5 py-2.5 text-sm',
  lg: 'px-6 py-3 text-base',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  as = 'button',
  ...props
}) {
  const Component = as;
  return (
    <Component
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-button font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className
      )}
      {...props}
    >
      {children}
    </Component>
  );
}
