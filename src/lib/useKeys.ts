import { useEffect, useRef } from 'react';

/** Global keyboard shortcuts. Ignored while typing in inputs unless `allowInInputs` lists the key. */
export function useKeys(map: Record<string, (e: KeyboardEvent) => void>, deps: unknown[] = [], allowInInputs: string[] = []) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      const key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (typing && !allowInInputs.includes(key)) return;
      const fn = ref.current[key];
      if (fn) { e.preventDefault(); fn(e); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
