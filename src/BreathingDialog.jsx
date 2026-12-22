import React, { useEffect, useRef, useState } from 'react';

export default function BreathingDialog({ onClose }) {
  const dialog = useRef(null);
  const [inhale, setInhale] = useState(true);
  useEffect(() => {
    dialog.current.showModal();
    const timer = setInterval(() => setInhale(value => !value), 4000);
    return () => clearInterval(timer);
  }, []);
  return <dialog ref={dialog} id="breath" onClose={onClose}>
    <button onClick={() => dialog.current.close()}>Close</button>
    <h2>Stay here for a moment.</h2><div className="orb" />
    <p aria-live="polite">{inhale ? 'Breathe in gently' : 'Breathe out slowly'}</p>
    <p>Follow at your own pace. Stop whenever you like.</p>
  </dialog>;
}
