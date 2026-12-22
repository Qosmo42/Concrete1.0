import type { ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
}

export function Card({ children, className = '', interactive = false }: CardProps) {
  const interactiveClasses = interactive
    ? 'transition-all duration-300 hover:-translate-y-1 hover:border-brand-200 hover:shadow-[var(--shadow-card)]'
    : '';

  return (
    <div
      className={`rounded-2xl border border-cream-300/90 bg-white p-6 shadow-[var(--shadow-soft)] ${interactiveClasses} ${className}`}
    >
      {children}
    </div>
  );
}
