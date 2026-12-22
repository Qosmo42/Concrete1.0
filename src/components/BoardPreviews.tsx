import type { GameId } from '../types';

function MiniWoodFrame({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="wood-board-frame"
      style={{
        width: '100%',
        height: '100%',
        padding: '7%',
        borderRadius: '11px',
      }}
    >
      <div className="wood-board-inner" style={{ borderRadius: '3px' }}>
        {children}
      </div>
    </div>
  );
}

export function BoardPreview({ game }: { game: GameId }) {
  if (game === 'chess') {
    const squares = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        squares.push(
          <rect
            key={`${r}-${c}`}
            x={8 + c * 10.5}
            y={8 + r * 10.5}
            width={10.5}
            height={10.5}
            fill={(r + c) % 2 === 1 ? '#146938' : '#FAF6ED'}
          />,
        );
      }
    }
    const blackCols = [0, 1, 2, 3, 4, 5, 6, 7];
    return (
      <MiniWoodFrame>
        <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect width="100" height="100" fill="#FAF6ED" />
          <rect x="7.5" y="7.5" width="85" height="85" fill="none" stroke="#146938" strokeWidth="1" />
          {squares}
          {blackCols.map((c) => (
            <g key={`b-${c}`}>
              <circle cx={13.25 + c * 10.5} cy={13.25} r={3.6} fill="#1E2023" stroke="#0B0C0D" strokeWidth="0.8" />
              <circle cx={13.25 + c * 10.5} cy={23.75} r={2.8} fill="#25282C" stroke="#0B0C0D" strokeWidth="0.7" />
              <circle cx={13.25 + c * 10.5} cy={76.25} r={2.8} fill="#FFFDF8" stroke="#6E5F4E" strokeWidth="0.8" />
              <circle cx={13.25 + c * 10.5} cy={86.75} r={3.6} fill="#FFFDF8" stroke="#6E5F4E" strokeWidth="0.9" />
            </g>
          ))}
        </svg>
      </MiniWoodFrame>
    );
  }

  if (game === 'checkers') {
    const squares = [];
    const pieces = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const dark = (r + c) % 2 === 1;
        const x = 8 + c * 10.5;
        const y = 8 + r * 10.5;
        squares.push(
          <rect
            key={`${r}-${c}`}
            x={x}
            y={y}
            width={10.5}
            height={10.5}
            fill={dark ? '#146938' : '#FAF6ED'}
          />,
        );
        if (dark && r < 3) {
          pieces.push(
            <g key={`p1-${r}-${c}`}>
              <circle cx={x + 5.25} cy={y + 5.7} r={3.9} fill="rgba(0,0,0,0.28)" />
              <circle cx={x + 5.25} cy={y + 5.25} r={3.8} fill="#D42E2E" stroke="#7E1414" strokeWidth="0.8" />
              <circle cx={x + 5.25} cy={y + 5.25} r={2.4} fill="none" stroke="#F47A7A" strokeWidth="0.6" />
            </g>,
          );
        } else if (dark && r > 4) {
          pieces.push(
            <g key={`p0-${r}-${c}`}>
              <circle cx={x + 5.25} cy={y + 5.7} r={3.9} fill="rgba(0,0,0,0.3)" />
              <circle cx={x + 5.25} cy={y + 5.25} r={3.8} fill="#22252A" stroke="#090A0C" strokeWidth="0.8" />
              <circle cx={x + 5.25} cy={y + 5.25} r={2.4} fill="none" stroke="#5D6470" strokeWidth="0.6" />
            </g>,
          );
        }
      }
    }
    return (
      <MiniWoodFrame>
        <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect width="100" height="100" fill="#FAF6ED" />
          <rect x="7.5" y="7.5" width="85" height="85" fill="none" stroke="#146938" strokeWidth="1" />
          {squares}
          {pieces}
        </svg>
      </MiniWoodFrame>
    );
  }

  if (game === 'ludo') {
    const cell = 100 / 15;
    return (
      <MiniWoodFrame>
        <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect width="100" height="100" fill="#FAF6ED" />
          {/* 4 corner yards with colored circles matching the reference photo */}
          {[
            { x: 0, y: 0, fill: '#1B65BC', light: '#569BE8' },
            { x: 9 * cell, y: 0, fill: '#1D8A44', light: '#55C47C' },
            { x: 9 * cell, y: 9 * cell, fill: '#D42E2E', light: '#EE6D6D' },
            { x: 0, y: 9 * cell, fill: '#EBB61E', light: '#FDE06A' },
          ].map((b, i) => (
            <g key={i}>
              <rect x={b.x} y={b.y} width={6 * cell} height={6 * cell} fill="#FAF6ED" stroke="#2D251E" strokeWidth="0.6" />
              <circle cx={b.x + 3 * cell} cy={b.y + 3 * cell} r={2.35 * cell} fill={b.fill} stroke="#2D251E" strokeWidth="0.7" />
              {[
                [-0.95, -0.95],
                [0.95, -0.95],
                [-0.95, 0.95],
                [0.95, 0.95],
              ].map(([dx, dy], j) => (
                <circle
                  key={j}
                  cx={b.x + (3 + dx) * cell}
                  cy={b.y + (3 + dy) * cell}
                  r={0.62 * cell}
                  fill={b.light}
                  stroke="#FFFFFF"
                  strokeWidth="0.6"
                />
              ))}
            </g>
          ))}
          {/* Colored home paths */}
          <rect x={cell} y={7 * cell} width={5 * cell} height={cell} fill="#1B65BC" />
          <rect x={7 * cell} y={cell} width={cell} height={5 * cell} fill="#1D8A44" />
          <rect x={9 * cell} y={7 * cell} width={5 * cell} height={cell} fill="#D42E2E" />
          <rect x={7 * cell} y={9 * cell} width={cell} height={5 * cell} fill="#EBB61E" />
          {/* Start cells */}
          <rect x={cell} y={6 * cell} width={cell} height={cell} fill="#1B65BC" />
          <rect x={8 * cell} y={cell} width={cell} height={cell} fill="#1D8A44" />
          <rect x={13 * cell} y={8 * cell} width={cell} height={cell} fill="#D42E2E" />
          <rect x={6 * cell} y={13 * cell} width={cell} height={cell} fill="#EBB61E" />
          {/* Grid lines on cross arms */}
          {[0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 13, 14].map((idx) => (
            <g key={`g-${idx}`} stroke="#2E2620" strokeWidth="0.45">
              <line x1={6 * cell} y1={idx * cell} x2={9 * cell} y2={idx * cell} />
              <line x1={idx * cell} y1={6 * cell} x2={idx * cell} y2={9 * cell} />
            </g>
          ))}
          {[6, 7, 8, 9].map((idx) => (
            <g key={`c-${idx}`} stroke="#2E2620" strokeWidth="0.45">
              <line x1={idx * cell} y1={0} x2={idx * cell} y2={100} />
              <line x1={0} y1={idx * cell} x2={100} y2={idx * cell} />
            </g>
          ))}
          {/* Center 4 triangles */}
          <polygon points={`${6 * cell},${6 * cell} ${9 * cell},${6 * cell} ${7.5 * cell},${7.5 * cell}`} fill="#1D8A44" stroke="#2E2620" strokeWidth="0.6" />
          <polygon points={`${9 * cell},${6 * cell} ${9 * cell},${9 * cell} ${7.5 * cell},${7.5 * cell}`} fill="#D42E2E" stroke="#2E2620" strokeWidth="0.6" />
          <polygon points={`${9 * cell},${9 * cell} ${6 * cell},${9 * cell} ${7.5 * cell},${7.5 * cell}`} fill="#EBB61E" stroke="#2E2620" strokeWidth="0.6" />
          <polygon points={`${6 * cell},${9 * cell} ${6 * cell},${6 * cell} ${7.5 * cell},${7.5 * cell}`} fill="#1B65BC" stroke="#2E2620" strokeWidth="0.6" />
        </svg>
      </MiniWoodFrame>
    );
  }

  // Trilha preview matching photo's navy-blue concentric rings & black/white discs
  const pts: [number, number][] = [
    [12, 12], [50, 12], [88, 12], [88, 50], [88, 88], [50, 88], [12, 88], [12, 50],
    [25, 25], [50, 25], [75, 25], [75, 50], [75, 75], [50, 75], [25, 75], [25, 50],
    [38, 38], [50, 38], [62, 38], [62, 50], [62, 62], [50, 62], [38, 62], [38, 50],
  ];
  const sampleWhite = [1, 10, 15, 21, 5];
  const sampleBlack = [0, 8, 14, 19, 13];
  return (
    <MiniWoodFrame>
      <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%', display: 'block' }}>
        <rect width="100" height="100" fill="#FAF6ED" />
        <g fill="none" stroke="#14335E" strokeWidth="2.4">
          <rect x="12" y="12" width="76" height="76" />
          <rect x="25" y="25" width="50" height="50" />
          <rect x="38" y="38" width="24" height="24" />
          <line x1="50" y1="12" x2="50" y2="38" />
          <line x1="50" y1="62" x2="50" y2="88" />
          <line x1="12" y1="50" x2="38" y2="50" />
          <line x1="62" y1="50" x2="88" y2="50" />
        </g>
        {pts.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="3.6" fill="#FAF6ED" stroke="#14335E" strokeWidth="1.9" />
        ))}
        {sampleBlack.map((idx) => (
          <circle key={`sb-${idx}`} cx={pts[idx][0]} cy={pts[idx][1]} r="4.6" fill="#202327" stroke="#090A0B" strokeWidth="0.9" />
        ))}
        {sampleWhite.map((idx) => (
          <circle key={`sw-${idx}`} cx={pts[idx][0]} cy={pts[idx][1]} r="4.6" fill="#FFFFFF" stroke="#6E6254" strokeWidth="1" />
        ))}
      </svg>
    </MiniWoodFrame>
  );
}
