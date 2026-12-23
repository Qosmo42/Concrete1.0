import { useEffect } from 'react';

/**
 * Locks document body scroll when a modal or drawer is open.
 * @param {boolean} isLocked
 */
export function useLockBodyScroll(isLocked) {
  useEffect(() => {
    if (!isLocked) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isLocked]);
}
