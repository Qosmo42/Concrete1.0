import { useEffect, useRef, useState } from 'react';

/**
 * Observes whether an element has entered the viewport.
 * @param {IntersectionObserverInit} options
 * @returns {[React.RefObject<HTMLElement>, boolean]}
 */
export function useInView(options = { threshold: 0.15, rootMargin: '0px' }) {
  const ref = useRef(null);
  const [isInView, setIsInView] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setIsInView(true);
        observer.unobserve(node);
      }
    }, options);

    observer.observe(node);
    return () => observer.disconnect();
  }, [options]);

  return [ref, isInView];
}
