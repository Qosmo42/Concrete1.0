import { memo } from 'react';
import { IMPACT_METRICS } from '../film/chapters';

export const ImpactMetricsStrip = memo(function ImpactMetricsStrip() {
  return (
    <section
      aria-label="Global impact metrics"
      className="mx-auto max-w-[1380px] px-6 pt-10 lg:px-10 lg:pt-12"
    >
      <div className="grid grid-cols-2 gap-x-8 gap-y-6 border-y border-white/8 py-7 sm:grid-cols-3 lg:grid-cols-6">
        {IMPACT_METRICS.map((item) => (
          <div key={item.label} className="min-w-0">
            <p className="font-mono text-2xl font-medium tracking-tight tabular-nums text-[#F5F5F7] sm:text-[26px]">
              {item.value}
            </p>
            <p className="mt-1 text-xs font-medium text-[#D4D4D8]">
              {item.label}
            </p>
            <p className="mt-0.5 text-xs text-[#71717A]">{item.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
});
