import { useEffect, useState } from 'react';

/**
 * Animates a numeric counter from 0 to target when triggered.
 * @param {number} target
 * @param {boolean} shouldStart
 * @param {number} duration
 * @returns {number}
 */
export function useCounter(target, shouldStart, duration = 1600) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!shouldStart) return;

    let startTime = null;
    let animationFrameId;

    const step = (timestamp) => {
      if (!startTime) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / duration, 1);
      // Ease out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(Math.floor(eased * target));

      if (progress < 1) {
        animationFrameId = requestAnimationFrame(step);
      } else {
        setCount(target);
      }
    };

    animationFrameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animationFrameId);
  }, [target, shouldStart, duration]);

  return count;
}
