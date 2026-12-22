import { useEffect, useRef, useState } from 'react';
import { formatCNY } from '@/utils/money';

/** 数字滚动：仅改变文本内容，配合 tabular-nums 保证不抖动；尊重 reduced-motion */
export function AnimatedNumber({
  cents,
  duration = 700,
  format = (v: number) => formatCNY(v),
  className,
}: {
  cents: number;
  duration?: number;
  format?: (v: number) => string;
  className?: string;
}) {
  const [display, setDisplay] = useState(cents);
  const fromRef = useRef(cents);

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const from = fromRef.current;
    if (reduce || from === cents) {
      setDisplay(cents);
      fromRef.current = cents;
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (cents - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = cents;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      fromRef.current = cents;
    };
  }, [cents, duration]);

  return <span className={`num ${className ?? ''}`}>{format(display)}</span>;
}
