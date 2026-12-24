import React from 'react';
import { useCountUp } from '../hooks/useCountUp';

export default function StatCard({ value, suffix = '', label, helper, dark = false }) {
  const { value: count, ref } = useCountUp(value, 1400);

  return (
    <div
      ref={ref}
      className={`rounded-3xl p-6 sm:p-7 transition-transform duration-300 hover:-translate-y-1 ${
        dark
          ? 'bg-white/10 border border-white/15 backdrop-blur-sm text-white'
          : 'bg-white border border-cream-300/90 shadow-card'
      }`}
    >
      <p
        className={`font-display text-3xl sm:text-4xl font-extrabold tracking-tight ${
          dark ? 'text-white' : 'text-forest'
        }`}
      >
        {count.toLocaleString()}
        <span className={dark ? 'text-peach' : 'text-peach-500'}>{suffix}</span>
      </p>
      <p
        className={`mt-2 text-sm font-semibold ${
          dark ? 'text-sage-100' : 'text-charcoal'
        }`}
      >
        {label}
      </p>
      {helper && (
        <p className={`mt-0.5 text-xs ${dark ? 'text-white/70' : 'text-charcoal-400'}`}>
          {helper}
        </p>
      )}
    </div>
  );
}
