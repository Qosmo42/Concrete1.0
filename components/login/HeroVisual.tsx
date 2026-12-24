import React, { useState } from 'react';
import { HERO_IMAGE_SRC } from './loginContent';

// Photo slot. With no photo configured (or if it fails to load) a clinical-network
// illustration is shown instead, so the layout never has a broken image.
const Illustration: React.FC = () => (
  <svg viewBox="0 0 600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <radialGradient id="wlGlow" cx="55%" cy="38%" r="55%">
        <stop offset="0%" stopColor="#20d6c5" stopOpacity="0.38" />
        <stop offset="60%" stopColor="#22b8e6" stopOpacity="0.08" />
        <stop offset="100%" stopColor="#061321" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="wlLine" x1="0" x2="1">
        <stop offset="0%" stopColor="#20d6c5" stopOpacity="0" />
        <stop offset="50%" stopColor="#20d6c5" />
        <stop offset="100%" stopColor="#22b8e6" stopOpacity="0.2" />
      </linearGradient>
    </defs>
    <rect width="600" height="900" fill="url(#wlGlow)" />
    <g fill="none" stroke="rgba(32,214,197,0.22)">
      <circle cx="330" cy="340" r="150" />
      <circle cx="330" cy="340" r="220" strokeDasharray="2 8" />
      <circle cx="330" cy="340" r="290" stroke="rgba(34,184,230,0.14)" />
    </g>
    <g fill="rgba(32,214,197,0.1)" stroke="#20d6c5" strokeOpacity="0.55" strokeWidth="1.5">
      <path d="M300 280h60v40h40v60h-40v40h-60v-40h-40v-60h40z" transform="translate(0 -10)" />
    </g>
    <polyline
      points="30,520 150,520 185,470 220,570 262,430 300,610 336,500 372,520 600,520"
      fill="none" stroke="url(#wlLine)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
      style={{ filter: 'drop-shadow(0 0 8px rgba(32,214,197,0.7))' }}
    />
    <g fill="#20d6c5">
      {[[330, 190], [480, 300], [190, 330], [450, 470], [250, 690], [470, 720]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="4" opacity="0.8" />
      ))}
    </g>
    <g stroke="rgba(32,214,197,0.25)" strokeWidth="1">
      <line x1="330" y1="190" x2="480" y2="300" /><line x1="190" y1="330" x2="330" y2="190" />
      <line x1="480" y1="300" x2="450" y2="470" /><line x1="250" y1="690" x2="450" y2="470" /><line x1="470" y1="720" x2="250" y2="690" />
    </g>
  </svg>
);

const HeroVisual: React.FC = () => {
  const [failed, setFailed] = useState(false);
  return (
    <div className="wl-visual" aria-hidden="true">
      {HERO_IMAGE_SRC && !failed ? (
        <img src={HERO_IMAGE_SRC} alt="" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <Illustration />
      )}
    </div>
  );
};

export default HeroVisual;
