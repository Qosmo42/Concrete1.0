import { useCallback, useEffect, useRef, useState } from 'react';

export function CustomCursor() {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const posRef = useRef({ x: -100, y: -100 });
  const [label, setLabel] = useState<string>('');
  const [isHot, setIsHot] = useState(false);
  const [visible, setVisible] = useState(false);

  const syncTargetAt = useCallback((x: number, y: number) => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const customTrigger = el?.closest('[data-cursor]') as HTMLElement | null;
    const interactive = el?.closest(
      'a, button, [role="button"], input, textarea, select, [data-cursor]'
    ) as HTMLElement | null;

    if (interactive) {
      setIsHot(true);
      setLabel(customTrigger?.getAttribute('data-cursor') || '');
    } else {
      setIsHot(false);
      setLabel('');
    }
  }, []);

  useEffect(() => {
    const isFinePointer = window.matchMedia('(pointer: fine)').matches;
    if (!isFinePointer) return;

    document.body.classList.add('custom-cursor-active');

    let mouseX = window.innerWidth / 2;
    let mouseY = window.innerHeight / 2;
    let ringX = mouseX;
    let ringY = mouseY;
    let rafId = 0;

    const onMouseMove = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      posRef.current = { x: mouseX, y: mouseY };
      setVisible(true);

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;
      }
      syncTargetAt(mouseX, mouseY);
    };

    const onRefresh = () => {
      window.requestAnimationFrame(() => {
        syncTargetAt(posRef.current.x, posRef.current.y);
      });
    };

    const onClearLabel = () => {
      setLabel('');
      setIsHot(false);
      window.requestAnimationFrame(() => {
        syncTargetAt(posRef.current.x, posRef.current.y);
      });
    };

    const onMouseLeave = () => setVisible(false);

    const tick = () => {
      ringX += (mouseX - ringX) * 0.17;
      ringY += (mouseY - ringY) * 0.17;
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`;
      }
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('scroll', onRefresh, { passive: true });
    window.addEventListener('click', onClearLabel);
    window.addEventListener('keydown', onClearLabel);
    document.addEventListener('mouseleave', onMouseLeave);
    rafId = requestAnimationFrame(tick);

    return () => {
      document.body.classList.remove('custom-cursor-active');
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('scroll', onRefresh);
      window.removeEventListener('click', onClearLabel);
      window.removeEventListener('keydown', onClearLabel);
      document.removeEventListener('mouseleave', onMouseLeave);
      cancelAnimationFrame(rafId);
    };
  }, [syncTargetAt]);

  if (!visible) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[120] hidden md:block">
      {/* Core Blend-Difference Dot */}
      <div
        ref={dotRef}
        className="fixed top-0 left-0 h-1.5 w-1.5 rounded-full bg-[#f6f1e7] mix-blend-difference"
      />
      {/* Lagging Transparent Orbital Ring + Non-Obscuring Micro Tag */}
      <div
        ref={ringRef}
        className={`fixed top-0 left-0 flex items-center justify-center rounded-full border transition-[width,height,border-color] duration-200 ease-out ${
          isHot
            ? 'h-11 w-11 border-[var(--accent)]'
            : 'h-8 w-8 border-[var(--border-gold)]'
        }`}
      >
        {label && (
          <span className="font-sans-ui absolute top-full mt-2 whitespace-nowrap rounded-full border border-[var(--border-gold)] bg-[#0b0a0c]/90 px-2.5 py-0.5 text-[8px] font-semibold tracking-[0.26em] text-[#e6cfa2] uppercase shadow-lg backdrop-blur-md">
            {label}
          </span>
        )}
      </div>
    </div>
  );
}
