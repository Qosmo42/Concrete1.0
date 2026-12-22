import React from 'react';

interface SvgProps {
  className?: string;
}

export const DharmachakraSVG: React.FC<SvgProps> = ({ className = 'w-24 h-24' }) => {
  const spokes = Array.from({ length: 24 }, (_, i) => i * 15);
  return (
    <svg
      viewBox="0 0 200 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="dharmaGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F2D794" />
          <stop offset="50%" stopColor="#D4AF65" />
          <stop offset="100%" stopColor="#A68238" />
        </linearGradient>
      </defs>
      {/* Outer rim */}
      <circle cx="100" cy="100" r="88" stroke="url(#dharmaGold)" strokeWidth="4" />
      <circle cx="100" cy="100" r="78" stroke="url(#dharmaGold)" strokeWidth="2" />
      {/* Outer auspicious beads */}
      {spokes.map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const x1 = 100 + Math.cos(rad) * 24;
        const y1 = 100 + Math.sin(rad) * 24;
        const x2 = 100 + Math.cos(rad) * 78;
        const y2 = 100 + Math.sin(rad) * 78;
        const bx = 100 + Math.cos(rad + Math.PI / 24) * 83;
        const by = 100 + Math.sin(rad + Math.PI / 24) * 83;
        const ox = 100 + Math.cos(rad) * 94;
        const oy = 100 + Math.sin(rad) * 94;
        return (
          <g key={deg}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="url(#dharmaGold)"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx={bx} cy={by} r="1.8" fill="url(#dharmaGold)" />
            <circle cx={ox} cy={oy} r="1.5" fill="url(#dharmaGold)" opacity="0.7" />
          </g>
        );
      })}
      {/* Inner hub */}
      <circle cx="100" cy="100" r="24" stroke="url(#dharmaGold)" strokeWidth="2.5" fill="#071B3A" fillOpacity="0.45" />
      <circle cx="100" cy="100" r="14" stroke="url(#dharmaGold)" strokeWidth="1.5" />
      <circle cx="100" cy="100" r="5" fill="url(#dharmaGold)" />
    </svg>
  );
};

export const BodhiLeafSVG: React.FC<SvgProps> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 64 76"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M32 6C32 6 10 18 10 38C10 51 20 59 32 62C44 59 54 51 54 38C54 18 32 6 32 6Z"
      fill="currentColor"
      fillOpacity="0.22"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    {/* Drip tip & stem */}
    <path d="M32 6L32 2M32 62C32 67 31 71 29 74" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    {/* Central and lateral veins */}
    <path d="M32 10V60" stroke="currentColor" strokeWidth="1.2" opacity="0.85" />
    <path d="M32 24L20 31M32 34L17 42M32 45L21 51" stroke="currentColor" strokeWidth="1" opacity="0.7" strokeLinecap="round" />
    <path d="M32 24L44 31M32 34L47 42M32 45L43 51" stroke="currentColor" strokeWidth="1" opacity="0.7" strokeLinecap="round" />
  </svg>
);

export const LotusFlowerSVG: React.FC<SvgProps> = ({ className = 'w-14 h-10' }) => (
  <svg
    viewBox="0 0 120 72"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Center petal */}
    <path
      d="M60 8C51 22 49 38 60 54C71 38 69 22 60 8Z"
      fill="currentColor"
      fillOpacity="0.22"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    {/* Inner left & right petals */}
    <path
      d="M60 54C46 46 39 30 43 16C52 24 57 38 60 54Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.4"
    />
    <path
      d="M60 54C74 46 81 30 77 16C68 24 63 38 60 54Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.4"
    />
    {/* Outer petals */}
    <path
      d="M60 56C40 53 26 41 24 27C37 30 50 40 60 56Z"
      fill="currentColor"
      fillOpacity="0.12"
      stroke="currentColor"
      strokeWidth="1.3"
    />
    <path
      d="M60 56C80 53 94 41 96 27C83 30 70 40 60 56Z"
      fill="currentColor"
      fillOpacity="0.12"
      stroke="currentColor"
      strokeWidth="1.3"
    />
    {/* Base leaves */}
    <path d="M16 58C35 64 85 64 104 58" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.8" />
    <circle cx="60" cy="58" r="2.2" fill="currentColor" />
  </svg>
);

export const CornerOrnamentSVG: React.FC<SvgProps> = ({ className = 'w-16 h-16' }) => (
  <svg
    viewBox="0 0 80 80"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path d="M4 76V16C4 9.37258 9.37258 4 16 4H76" stroke="currentColor" strokeWidth="1.5" />
    <path d="M11 66V20C11 15.0294 15.0294 11 20 11H66" stroke="currentColor" strokeWidth="0.9" opacity="0.7" />
    <path
      d="M16 16C26 16 32 22 32 22C32 22 26 28 16 28C16 28 22 22 16 16Z"
      stroke="currentColor"
      strokeWidth="1.1"
      fill="currentColor"
      fillOpacity="0.15"
    />
    <circle cx="11" cy="11" r="2.5" fill="currentColor" />
  </svg>
);

export const BuddhistFlagRibbon: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`grid grid-cols-5 h-1 w-32 sm:w-44 overflow-hidden rounded-full mx-auto opacity-90 ${className}`}
    role="presentation"
    aria-hidden="true"
  >
    <span className="bg-[#1B4B8A]" />
    <span className="bg-[#E5B84B]" />
    <span className="bg-[#B83227]" />
    <span className="bg-[#FFF9ED]" />
    <span className="bg-[#D97724]" />
  </div>
);

export const ViharaArchBackdrop: React.FC<SvgProps> = ({ className = '' }) => (
  <svg
    viewBox="0 0 1200 520"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    {/* Distant Stupa Dome & Harmika */}
    <path
      d="M320 520C320 355 445 235 600 235C755 235 880 355 880 520"
      stroke="#D4AF65"
      strokeOpacity="0.14"
      strokeWidth="1.5"
    />
    <path
      d="M380 520C380 385 478 288 600 288C722 288 820 385 820 520"
      stroke="#D4AF65"
      strokeOpacity="0.1"
      strokeWidth="1"
    />
    {/* Stupa Spire */}
    <rect x="572" y="205" width="56" height="30" stroke="#D4AF65" strokeOpacity="0.16" strokeWidth="1.2" />
    <line x1="600" y1="128" x2="600" y2="205" stroke="#D4AF65" strokeOpacity="0.18" strokeWidth="1.4" />
    <line x1="582" y1="162" x2="618" y2="162" stroke="#D4AF65" strokeOpacity="0.16" strokeWidth="1.2" />
    <line x1="587" y1="176" x2="613" y2="176" stroke="#D4AF65" strokeOpacity="0.16" strokeWidth="1.2" />
    <line x1="591" y1="190" x2="609" y2="190" stroke="#D4AF65" strokeOpacity="0.16" strokeWidth="1.2" />
    {/* Chaitya Torana Arch */}
    <path
      d="M150 520V250C150 110 350 40 600 40C850 40 1050 110 1050 250V520"
      stroke="#D4AF65"
      strokeOpacity="0.12"
      strokeWidth="1.5"
    />
  </svg>
);

const PARTICLES = [
  { left: '8%', delay: '0s', duration: '15s', size: 'w-5 h-5', alt: false, kind: 'leaf' },
  { left: '22%', delay: '3.2s', duration: '18s', size: 'w-4 h-4', alt: true, kind: 'petal' },
  { left: '38%', delay: '6.5s', duration: '16s', size: 'w-1.5 h-1.5', alt: false, kind: 'spark' },
  { left: '54%', delay: '1.8s', duration: '19s', size: 'w-5 h-5', alt: true, kind: 'leaf' },
  { left: '70%', delay: '5s', duration: '14s', size: 'w-4 h-4', alt: false, kind: 'petal' },
  { left: '86%', delay: '2.5s', duration: '17s', size: 'w-5 h-5', alt: true, kind: 'leaf' },
  { left: '93%', delay: '7.5s', duration: '16s', size: 'w-1.5 h-1.5', alt: false, kind: 'spark' },
];

export const FloatingAmbience: React.FC<{ density?: 'normal' | 'subtle' }> = ({
  density = 'normal',
}) => {
  const items = density === 'subtle' ? PARTICLES.slice(0, 4) : PARTICLES;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {items.map((item, idx) => (
        <div
          key={idx}
          style={{
            left: item.left,
            animationDelay: item.delay,
            animationDuration: item.duration,
          }}
          className={`absolute -top-10 ${
            item.alt ? 'animate-drift-down-alt' : 'animate-drift-down'
          } text-[#D4AF65]/45`}
        >
          {item.kind === 'leaf' && <BodhiLeafSVG className={item.size} />}
          {item.kind === 'petal' && (
            <svg viewBox="0 0 24 24" className={item.size} fill="currentColor">
              <path d="M12 2C7 8 7 16 12 22C17 16 17 8 12 2Z" fillOpacity="0.45" />
            </svg>
          )}
          {item.kind === 'spark' && (
            <span className="block w-1.5 h-1.5 rounded-full bg-[#E8C984]/60 shadow-[0_0_8px_#D4AF65]" />
          )}
        </div>
      ))}
    </div>
  );
};
