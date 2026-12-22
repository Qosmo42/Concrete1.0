import { useEffect, useState } from 'react';
import { LogoMark } from './Brand';

export function LaunchAnimation({ onComplete }: { onComplete: () => void }) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onComplete();
      return;
    }

    const leaveTimer = window.setTimeout(() => setLeaving(true), 1000);
    const completeTimer = window.setTimeout(onComplete, 1400);
    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(completeTimer);
    };
  }, [onComplete]);

  return (
    <div
      className={`launch-screen ${leaving ? 'launch-screen-leaving' : ''}`}
      role="status"
      aria-label="Ouverture de Maelia"
    >
      <span className="launch-orb launch-orb-one" aria-hidden="true" />
      <span className="launch-orb launch-orb-two" aria-hidden="true" />
      <div className="launch-content">
        <div className="launch-logo-wrap" aria-hidden="true">
          <span className="launch-thread launch-thread-one" />
          <span className="launch-thread launch-thread-two" />
          <LogoMark size={84} />
        </div>
        <strong className="launch-title">maelia</strong>
        <span className="launch-subtitle">STUDIO DE CROCHET</span>
        <div className="launch-progress" aria-hidden="true"><span /></div>
        <span className="launch-caption">Vos idées prennent forme</span>
      </div>
    </div>
  );
}
