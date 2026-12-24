import React from 'react';
import { classNames } from '../../utils/helpers';

const TONES = {
  forest: 'bg-forest text-white',
  sage: 'bg-sage-100 text-forest-800 border border-sage-200/80',
  peach: 'bg-peach-100 text-peach-600 border border-peach-200/80',
  cream: 'bg-cream-200 text-charcoal-600 border border-cream-300',
  white: 'bg-white/95 text-forest backdrop-blur-sm shadow-sm',
  neutral: 'bg-charcoal-50 text-charcoal-500 border border-charcoal-100',
  red: 'bg-red-50 text-red-700 border border-red-200',
  amber: 'bg-amber-50 text-amber-800 border border-amber-200',
  emerald: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
};

export default function Badge({
  children,
  tone = 'sage',
  size = 'sm',
  className = '',
  dot = false,
}) {
  return (
    <span
      className={classNames(
        'inline-flex items-center gap-1.5 font-medium rounded-full whitespace-nowrap',
        size === 'xs' ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs',
        TONES[tone] || TONES.sage,
        className
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />}
      {children}
    </span>
  );
}
