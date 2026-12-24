import React from 'react';

export default function SkeletonCard() {
  return (
    <div className="rounded-3xl bg-white border border-cream-300 overflow-hidden shadow-card">
      <div className="relative h-52 bg-cream-200 overflow-hidden">
        <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/50 to-transparent" />
      </div>
      <div className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <div className="h-5 w-20 rounded-full bg-cream-200 animate-pulse" />
          <div className="h-5 w-16 rounded-full bg-cream-200 animate-pulse" />
        </div>
        <div className="h-6 w-4/5 rounded-lg bg-cream-200 animate-pulse" />
        <div className="space-y-2">
          <div className="h-3.5 w-full rounded bg-cream-200 animate-pulse" />
          <div className="h-3.5 w-2/3 rounded bg-cream-200 animate-pulse" />
        </div>
        <div className="pt-3 border-t border-cream-200 flex items-center justify-between">
          <div className="h-8 w-24 rounded-full bg-cream-200 animate-pulse" />
          <div className="h-9 w-28 rounded-full bg-cream-200 animate-pulse" />
        </div>
      </div>
    </div>
  );
}
