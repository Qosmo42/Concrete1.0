import React, { useEffect, useRef } from 'react';

interface TapRippleLayerProps {
  /** 'auth' uses warm lilac-cream ripples on dark canopy; 'workspace' uses soft forest-emerald ripples. */
  variant?: 'auth' | 'workspace';
}

/**
 * Lightweight global tap/click ripple overlay.
 * Uses direct DOM insertion + CSS keyframes with automatic cleanup on animationend
 * so there are zero React re-renders per tap.
 */
export function TapRippleLayer({ variant = 'workspace' }: TapRippleLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const variantRef = useRef(variant);

  useEffect(() => {
    variantRef.current = variant;
  }, [variant]);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const onPointerDown = (e: PointerEvent) => {
      const container = layerRef.current;
      if (!container) return;

      const isAuth = variantRef.current === 'auth';
      const ring = document.createElement('span');
      ring.className = isAuth ? 'lo-tap-ripple lo-tap-ripple-auth' : 'lo-tap-ripple lo-tap-ripple-app';
      ring.style.left = `${e.clientX}px`;
      ring.style.top = `${e.clientY}px`;
      container.appendChild(ring);

      const dot = document.createElement('span');
      dot.className = isAuth ? 'lo-tap-spark lo-tap-spark-auth' : 'lo-tap-spark lo-tap-spark-app';
      dot.style.left = `${e.clientX}px`;
      dot.style.top = `${e.clientY}px`;
      container.appendChild(dot);

      const cleanup = () => {
        ring.remove();
        dot.remove();
      };
      ring.addEventListener('animationend', cleanup, { once: true });
      // Safety fallback in case animation is interrupted
      window.setTimeout(cleanup, 750);
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[90] overflow-hidden"
    />
  );
}
