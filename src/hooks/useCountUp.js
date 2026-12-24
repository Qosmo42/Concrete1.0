import { useState, useEffect, useRef } from 'react';

export function useCountUp(target, duration = 1400, startWhenVisible = true) {
  const [value, setValue] = useState(0);
  const ref = useRef(null);

  useEffect(() => {
    let frameId = 0;
    let started = false;
    let observer;

    const startAnimation = () => {
      if (started) return;
      started = true;
      const startTime = performance.now();

      const tick = (now) => {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        setValue(Math.floor(eased * target));
        if (progress < 1) {
          frameId = requestAnimationFrame(tick);
        } else {
          setValue(target);
        }
      };

      frameId = requestAnimationFrame(tick);
    };

    if (!startWhenVisible || !ref.current || typeof IntersectionObserver === 'undefined') {
      startAnimation();
    } else {
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            startAnimation();
            observer.disconnect();
          }
        },
        { threshold: 0.2 }
      );
      observer.observe(ref.current);
    }

    return () => {
      if (observer) observer.disconnect();
      cancelAnimationFrame(frameId);
    };
  }, [target, duration, startWhenVisible]);

  return { value, ref };
}
