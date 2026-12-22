import type { ReactNode } from 'react';

type BadgeVariant = 'brand' | 'cream' | 'neutral' | 'outline';

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  brand: 'bg-brand-100 text-brand-800 border border-brand-200/80',
  cream: 'bg-cream-200 text-ink-700 border border-cream-300',
  neutral: 'bg-stone-100 text-ink-700 border border-stone-200/80',
  outline: 'bg-white/90 text-brand-700 border border-brand-200',
};

export function Badge({ children, variant = 'brand', className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold tracking-wide ${variantClasses[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
