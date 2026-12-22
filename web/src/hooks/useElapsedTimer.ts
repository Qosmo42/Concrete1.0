import { useEffect, useState } from "react";

export function useElapsedTimer(active: boolean): number {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!active) return;
    const startAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - startAt) / 1000));
    }, 1000);
    return () => {
      window.clearInterval(timer);
      setElapsed(0);
    };
  }, [active]);

  return active ? elapsed : 0;
}
