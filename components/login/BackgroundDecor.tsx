import React from 'react';

// Restrained atmosphere: faint network pattern, thin rings and a few drifting particles.
// Purely decorative (aria-hidden); animation is CSS-only and disabled for reduced-motion users.
const NODES: Array<[number, number]> = [
  [8, 22], [22, 12], [36, 30], [52, 16], [66, 34], [80, 20], [92, 40],
  [14, 58], [30, 70], [46, 56], [62, 76], [78, 62], [90, 82], [24, 90], [54, 92],
];
const LINKS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [2, 9], [4, 9], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [8, 13], [10, 14], [4, 11],
];
const PARTICLES = [
  { l: '12%', t: '18%', d: '0s' }, { l: '34%', t: '8%', d: '2s' }, { l: '58%', t: '26%', d: '4s' },
  { l: '8%', t: '52%', d: '1s' }, { l: '26%', t: '78%', d: '3s' }, { l: '48%', t: '64%', d: '5s' },
  { l: '70%', t: '12%', d: '6s' }, { l: '82%', t: '46%', d: '2.5s' }, { l: '64%', t: '84%', d: '1.5s' },
  { l: '90%', t: '70%', d: '4.5s' }, { l: '40%', t: '40%', d: '7s' }, { l: '18%', t: '90%', d: '3.5s' },
];

const BackgroundDecor: React.FC = () => (
  <div className="wl-decor" aria-hidden="true">
    <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
      <g stroke="rgba(32,214,197,0.16)" strokeWidth="0.12" vectorEffect="non-scaling-stroke">
        {LINKS.map(([a, b]) => (
          <line key={`${a}-${b}`} x1={NODES[a][0]} y1={NODES[a][1]} x2={NODES[b][0]} y2={NODES[b][1]} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
      <g fill="rgba(32,214,197,0.35)">
        {NODES.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.28" />)}
      </g>
    </svg>
    <span className="wl-ring r1" />
    <span className="wl-ring r2" />
    <span className="wl-ring r3" />
    {PARTICLES.map((p, i) => (
      <span key={i} className="wl-particle" style={{ left: p.l, top: p.t, animationDelay: `${p.d}, ${p.d}` }} />
    ))}
  </div>
);

export default BackgroundDecor;
