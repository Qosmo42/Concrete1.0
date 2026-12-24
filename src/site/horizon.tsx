'use client';

import { useEffect, useRef, useState } from 'react';

import { RimLight } from '@/light/rim-light';

/** A planet's edge along the bottom of the page. The picture covers the whole page, so the grain does too. */
export function Horizon() {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number; band: number } | null>(null);
  const [lit, setLit] = useState(false);

  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height, band: Math.min(520, Math.max(300, window.innerHeight * 0.46)) });
    });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  // The edge is measured in `band`, the strip it takes at the bottom, and a light in the page's short side.
  const part = size ? size.band / Math.min(size.width, size.height) : 0;

  return (
    <div className="about-art" data-lit={lit} ref={box}>
      {size && (
        <RimLight
          width={5200 * part}
          height={3000 * part}
          y={50 + (110 * size.band) / size.height}
          tilt={0}
          line={7 * part}
          blur={60 * part}
          soft={315}
          halo={85}
          tint={78}
          grain={7}
          top="#121212"
          bottom="#121212"
          glow="#ff8a7e"
          rim="#f2f2f2"
          onTurn={() => setLit(true)}
        />
      )}
    </div>
  );
}
