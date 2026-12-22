import { useEffect, useMemo, useRef, useState } from 'react';
import { Dices, Star } from 'lucide-react';
import type { LudoCornerColor, MatchConfig, PieceColorSpec } from '../types';
import { PIECE_COLORS } from '../constants/colors';
import {
  applyLudoPawnMove,
  applyLudoRoll,
  createInitialLudoState,
  getMovablePawnIds,
  getPawnGridCoord,
  LUDO_OUTER_TRACK,
  LUDO_STAR_TILES,
  type LudoGameState,
} from '../engines/ludo';
import { GameTopBar } from '../components/GameTopBar';
import { VictoryModal } from '../components/VictoryModal';
import { playCapture, playDiceRoll, playSpecial, playVictory, playWoodTap } from '../utils/sound';

interface LudoGameProps {
  config: MatchConfig;
  initialState?: LudoGameState | null;
  soundOn: boolean;
  onStateChange: (state: LudoGameState) => void;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onOpenRules: () => void;
  onBack: () => void;
  onChangeSetup: () => void;
}

const YARD_CENTERS: Record<LudoCornerColor, { cx: number; cy: number; spots: [number, number][] }> = {
  cobalt: {
    cx: 30,
    cy: 30,
    spots: [
      [20.5, 20.5],
      [39.5, 20.5],
      [20.5, 39.5],
      [39.5, 39.5],
    ],
  },
  emerald: {
    cx: 120,
    cy: 30,
    spots: [
      [110.5, 20.5],
      [129.5, 20.5],
      [110.5, 39.5],
      [129.5, 39.5],
    ],
  },
  crimson: {
    cx: 120,
    cy: 120,
    spots: [
      [110.5, 110.5],
      [129.5, 110.5],
      [110.5, 129.5],
      [129.5, 129.5],
    ],
  },
  amber: {
    cx: 30,
    cy: 120,
    spots: [
      [20.5, 110.5],
      [39.5, 110.5],
      [20.5, 129.5],
      [39.5, 129.5],
    ],
  },
};

const FINISH_SPOTS: Record<LudoCornerColor, [number, number][]> = {
  cobalt: [
    [64.5, 70],
    [64.5, 75],
    [64.5, 80],
    [69.5, 75],
  ],
  emerald: [
    [70, 64.5],
    [75, 64.5],
    [80, 64.5],
    [75, 69.5],
  ],
  crimson: [
    [85.5, 70],
    [85.5, 75],
    [85.5, 80],
    [80.5, 75],
  ],
  amber: [
    [70, 85.5],
    [75, 85.5],
    [80, 85.5],
    [75, 80.5],
  ],
};

const DIE_PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

function TactileDie({
  value,
  rolling,
  disabled,
  accentColor,
  onRoll,
}: {
  value: number;
  rolling: boolean;
  disabled: boolean;
  accentColor: string;
  onRoll: () => void;
}) {
  const pips = DIE_PIPS[value] ?? DIE_PIPS[1];
  return (
    <button
      type="button"
      onClick={onRoll}
      disabled={disabled}
      aria-label={`Dado mostrando ${value}. Toque para jogar`}
      className={rolling ? 'dice-rolling' : undefined}
      style={{
        width: 56,
        height: 56,
        borderRadius: 13,
        flexShrink: 0,
        background: 'linear-gradient(145deg, #FFFFFF 0%, #F7F1E2 65%, #E3D6BC 100%)',
        border: `2.5px solid ${disabled ? '#BFA988' : accentColor}`,
        boxShadow: disabled
          ? '0 3px 8px rgba(20, 10, 4, 0.25)'
          : `0 0 0 3px rgba(235, 191, 46, 0.45), 0 8px 16px rgba(20, 10, 4, 0.42), inset 0 2px 2px rgba(255,255,255,0.9)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'transform 0.14s ease',
      }}
    >
      <svg viewBox="0 0 100 100" style={{ width: '84%', height: '84%' }}>
        {pips.map(([cx, cy], i) => (
          <circle key={i} cx={cx} cy={cy} r={10.5} fill="#1F1812" />
        ))}
      </svg>
    </button>
  );
}

function LudoPawnSVG({
  x,
  y,
  spec,
  scale = 1,
  movable,
  onClick,
}: {
  x: number;
  y: number;
  spec: PieceColorSpec;
  scale?: number;
  movable: boolean;
  onClick?: () => void;
}) {
  const gradId = `lp-${spec.id}`;
  return (
    <g
      transform={`translate(${x}, ${y}) scale(${scale})`}
      style={{
        cursor: movable ? 'pointer' : 'default',
        transition: 'transform 0.1s ease-out',
      }}
      onClick={movable ? onClick : undefined}
    >
      {movable && (
        <circle
          cx={0}
          cy={0.4}
          r={5.8}
          fill="rgba(255, 255, 255, 0.85)"
          stroke="#EBBF2E"
          strokeWidth={1.3}
          style={{ animation: 'pulse-ring 1.05s ease-in-out infinite', transformOrigin: '0 0' }}
        />
      )}
      {/* Grounded shadow */}
      <ellipse cx={0} cy={2.6} rx={3.6} ry={1.7} fill="rgba(20, 10, 4, 0.38)" />
      {/* Conical pawn body matching the reference photo */}
      <path
        d="M -3.3 2.2 L -1.5 -3.4 Q 0 -4.2 1.5 -3.4 L 3.3 2.2 Q 0 3.6 -3.3 2.2 Z"
        fill={`url(#${gradId})`}
        stroke={spec.stroke}
        strokeWidth={0.75}
        strokeLinejoin="round"
      />
      {/* Pawn spherical head */}
      <circle
        cx={0}
        cy={-4.1}
        r={2.35}
        fill={`url(#${gradId})`}
        stroke={spec.stroke}
        strokeWidth={0.75}
      />
      {/* Specular shine */}
      <circle cx={-0.8} cy={-4.8} r={0.7} fill="#FFFFFF" fillOpacity={0.7} />
      {/* Generous invisible hit area for mobile fingers */}
      {movable && <circle cx={0} cy={-1} r={7.2} fill="transparent" />}
    </g>
  );
}

export function LudoGame({
  config,
  initialState,
  soundOn,
  onStateChange,
  onToggleSound,
  onOpenSettings,
  onOpenRules,
  onBack,
  onChangeSetup,
}: LudoGameProps) {
  const rules = config.rules.ludo;
  const [state, setState] = useState<LudoGameState>(
    () => initialState ?? createInitialLudoState(config.players),
  );
  const [isRolling, setIsRolling] = useState(false);
  const [displayDie, setDisplayDie] = useState<number>(state.diceValue ?? 6);
  const [hopOverride, setHopOverride] = useState<{
    playerIndex: number;
    pawnId: number;
    progress: number;
  } | null>(null);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [firstPlacePrompt, setFirstPlacePrompt] = useState<number | null>(null);

  const timersRef = useRef<number[]>([]);

  function clearTimers() {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
      window.clearInterval(id);
    }
    timersRef.current = [];
  }

  useEffect(() => {
    return () => clearTimers();
  }, []);

  useEffect(() => {
    onStateChange(state);
  }, [state, onStateChange]);

  const activePlayer = state.players[state.currentPlayerIndex];
  const activeSpec = PIECE_COLORS[activePlayer.color];

  const movablePawnIds = useMemo(() => {
    if (state.phase !== 'selecting' || state.diceValue === null || hopOverride || isRolling) {
      return [];
    }
    return getMovablePawnIds(state, state.diceValue, rules);
  }, [state, rules, hopOverride, isRolling]);

  function performAnimatedPawnMove(currentState: LudoGameState, pawnId: number) {
    if (currentState.phase !== 'selecting' || currentState.diceValue === null) return;
    const pIdx = currentState.currentPlayerIndex;
    const pawn = currentState.players[pIdx].pawns[pawnId];
    if (!pawn) return;

    const startProg = pawn.progress;
    const endProg = startProg === -1 ? 0 : Math.min(56, startProg + currentState.diceValue);

    const steps: number[] = [];
    if (startProg === -1) {
      steps.push(0);
    } else {
      for (let p = startProg + 1; p <= endProg; p++) {
        steps.push(p);
      }
    }

    let stepIdx = 0;
    function nextHop() {
      if (stepIdx < steps.length) {
        const prog = steps[stepIdx];
        setHopOverride({ playerIndex: pIdx, pawnId, progress: prog });
        playWoodTap(0.95 + stepIdx * 0.06);
        stepIdx++;
        const t = window.setTimeout(nextHop, 95);
        timersRef.current.push(t);
      } else {
        setHopOverride(null);
        const res = applyLudoPawnMove(currentState, pawnId, rules);
        if (!res) return;
        setState(res.nextState);
        if (res.nextState.phase === 'finished') {
          playVictory();
        } else if (res.playerJustFinished && res.nextState.rankings.length === 1 && currentState.players.length > 2) {
          playVictory();
          setFirstPlacePrompt(pIdx);
        } else if (res.didReachHome) {
          playSpecial();
        } else if (res.didCapture) {
          playCapture();
        }
      }
    }

    nextHop();
  }

  function handleRollDice() {
    if (state.phase !== 'rolling' || isRolling || hopOverride) return;
    setIsRolling(true);
    playDiceRoll();

    let ticks = 0;
    const intervalId = window.setInterval(() => {
      ticks++;
      setDisplayDie(Math.floor(Math.random() * 6) + 1);
      if (ticks >= 7) {
        window.clearInterval(intervalId);
        const finalValue = Math.floor(Math.random() * 6) + 1;
        setDisplayDie(finalValue);
        setIsRolling(false);

        const rolled = applyLudoRoll(state, finalValue, rules);
        setState(rolled.nextState);

        if (rolled.threeSixesPenalty) {
          playCapture();
        } else if (rolled.passedTurn) {
          playWoodTap(0.75);
        } else if (rolled.movablePawnIds.length === 1) {
          // Only one legal pawn -> auto-move cleanly after a short beat so player sees the die!
          const onlyPawnId = rolled.movablePawnIds[0];
          const t = window.setTimeout(() => {
            performAnimatedPawnMove(rolled.nextState, onlyPawnId);
          }, 360);
          timersRef.current.push(t);
        }
      }
    }, 52);
    timersRef.current.push(intervalId);
  }

  function handlePawnTap(pawnId: number) {
    if (!movablePawnIds.includes(pawnId) || hopOverride || isRolling) return;
    performAnimatedPawnMove(state, pawnId);
  }

  function handleRestartConfirmed() {
    clearTimers();
    playWoodTap(1.0);
    setHopOverride(null);
    setIsRolling(false);
    setFirstPlacePrompt(null);
    setState(createInitialLudoState(config.players));
    setDisplayDie(6);
    setConfirmRestart(false);
  }

  function handleEndAfterFirstPlace() {
    setFirstPlacePrompt(null);
    const remaining = state.players
      .map((_, idx) => idx)
      .filter((idx) => !state.rankings.includes(idx))
      .sort((a, b) => {
        const sumA = state.players[a].pawns.reduce((s, p) => s + Math.max(0, p.progress), 0);
        const sumB = state.players[b].pawns.reduce((s, p) => s + Math.max(0, p.progress), 0);
        return sumB - sumA;
      });
    setState((s) => ({
      ...s,
      phase: 'finished',
      rankings: [...s.rankings, ...remaining],
    }));
  }

  // Group all pawns by visual coordinates so shared tiles fan out cleanly
  const renderedPawns = useMemo(() => {
    type RawPawn = {
      key: string;
      playerIndex: number;
      pawnId: number;
      color: LudoCornerColor;
      progress: number;
      x: number;
      y: number;
      tileKey: string | null;
      movable: boolean;
    };

    const items: RawPawn[] = [];
    state.players.forEach((pl, pIdx) => {
      pl.pawns.forEach((pw) => {
        const prog =
          hopOverride && hopOverride.playerIndex === pIdx && hopOverride.pawnId === pw.id
            ? hopOverride.progress
            : pw.progress;

        let x = 0;
        let y = 0;
        let tileKey: string | null = null;

        if (prog === -1) {
          [x, y] = YARD_CENTERS[pl.color].spots[pw.id];
        } else if (prog === 56) {
          [x, y] = FINISH_SPOTS[pl.color][pw.id];
        } else {
          const coord = getPawnGridCoord(pl.color, prog)!;
          x = coord[1] * 10 + 5;
          y = coord[0] * 10 + 5;
          tileKey = `${coord[0]},${coord[1]}`;
        }

        items.push({
          key: `${pIdx}-${pw.id}`,
          playerIndex: pIdx,
          pawnId: pw.id,
          color: pl.color,
          progress: prog,
          x,
          y,
          tileKey,
          movable: pIdx === state.currentPlayerIndex && movablePawnIds.includes(pw.id),
        });
      });
    });

    // Apply neat sub-offsets when multiple pawns share one tile
    const byTile = new Map<string, RawPawn[]>();
    for (const item of items) {
      if (!item.tileKey) continue;
      const list = byTile.get(item.tileKey) ?? [];
      list.push(item);
      byTile.set(item.tileKey, list);
    }

    const offsetsMap: Record<number, [number, number][]> = {
      2: [
        [-2.3, -1.3],
        [2.3, 1.5],
      ],
      3: [
        [0, -2.2],
        [-2.4, 1.8],
        [2.4, 1.8],
      ],
      4: [
        [-2.2, -2.0],
        [2.2, -2.0],
        [-2.2, 2.0],
        [2.2, 2.0],
      ],
    };

    return items
      .map((item) => {
        if (!item.tileKey) return { ...item, scale: 1 };
        const group = byTile.get(item.tileKey)!;
        if (group.length <= 1) return { ...item, scale: 1 };
        const idx = group.indexOf(item);
        const presets = offsetsMap[Math.min(4, group.length)];
        const [dx, dy] = presets[idx % presets.length];
        return {
          ...item,
          x: item.x + dx,
          y: item.y + dy,
          scale: group.length === 2 ? 0.86 : 0.76,
        };
      })
      // Draw movable pawns on top so they are always easiest to tap
      .sort((a, b) => Number(a.movable) - Number(b.movable) || a.y - b.y);
  }, [state, hopOverride, movablePawnIds]);

  const starCoords = useMemo(
    () => Array.from(LUDO_STAR_TILES).map((idx) => LUDO_OUTER_TRACK[idx]),
    [],
  );

  return (
    <div className="game-screen">
      <GameTopBar
        game="ludo"
        soundOn={soundOn}
        onBack={onBack}
        onOpenSettings={onOpenSettings}
        onOpenRules={onOpenRules}
        onToggleSound={onToggleSound}
        onRestart={() => setConfirmRestart(true)}
      />

      <main className="game-stage" style={{ gap: 8 }}>
        {/* Compact multi-player strip */}
        <div
          style={{
            width: 'min(95vw, 580px)',
            display: 'grid',
            gridTemplateColumns: `repeat(${state.players.length}, minmax(0, 1fr))`,
            gap: 6,
          }}
        >
          {state.players.map((pl, idx) => {
            const spec = PIECE_COLORS[pl.color];
            const isActive = state.phase !== 'finished' && state.currentPlayerIndex === idx;
            const homeCount = pl.pawns.filter((p) => p.progress === 56).length;
            const rankPos = state.rankings.indexOf(idx);

            return (
              <div
                key={pl.playerId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 46,
                  padding: '0 8px',
                  borderRadius: 11,
                  background: isActive ? '#FFFDF8' : 'rgba(250, 246, 237, 0.85)',
                  border: isActive ? '2px solid var(--parlor-gold)' : '2px solid rgba(179, 137, 83, 0.65)',
                  boxShadow: isActive ? '0 0 0 2px rgba(235,191,46,0.3)' : undefined,
                  minWidth: 0,
                  overflow: 'hidden',
                }}
              >
                <span
                  className="player-dot"
                  style={{
                    width: 16,
                    height: 16,
                    background: spec.main,
                    border: `1.5px solid ${spec.stroke}`,
                  }}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {pl.name}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
                    {rankPos !== -1 ? `${rankPos + 1}º lugar` : `${homeCount}/4 no centro`}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Classic wooden-framed Ludo board */}
        <div className="board-sizer ludo-sizer">
          <div className="wood-board-frame" style={{ width: '100%', height: '100%' }}>
            <div className="wood-board-inner">
              <svg
                viewBox="0 0 150 150"
                style={{ width: '100%', height: '100%', display: 'block', userSelect: 'none' }}
              >
                <defs>
                  {(['cobalt', 'emerald', 'crimson', 'amber'] as LudoCornerColor[]).map((c) => {
                    const spec = PIECE_COLORS[c];
                    return (
                      <linearGradient key={c} id={`lp-${c}`} x1="0.15" y1="0.1" x2="0.9" y2="0.95">
                        <stop offset="0%" stopColor={spec.light} />
                        <stop offset="55%" stopColor={spec.main} />
                        <stop offset="100%" stopColor={spec.dark} />
                      </linearGradient>
                    );
                  })}
                </defs>

                <rect width="150" height="150" fill="#FAF6ED" />

                {/* 4 corner circular yards faithfully matching the photo */}
                {(
                  [
                    { color: 'cobalt' as const, x: 0, y: 0 },
                    { color: 'emerald' as const, x: 90, y: 0 },
                    { color: 'crimson' as const, x: 90, y: 90 },
                    { color: 'amber' as const, x: 0, y: 90 },
                  ] as const
                ).map(({ color, x, y }) => {
                  const spec = PIECE_COLORS[color];
                  const isParticipating = state.players.some((p) => p.color === color);
                  const yard = YARD_CENTERS[color];
                  return (
                    <g key={color} opacity={isParticipating ? 1 : 0.45}>
                      <rect
                        x={x}
                        y={y}
                        width={60}
                        height={60}
                        fill="#FAF6ED"
                        stroke="#2B221B"
                        strokeWidth={0.8}
                      />
                      <circle
                        cx={yard.cx}
                        cy={yard.cy}
                        r={23.5}
                        fill={spec.main}
                        stroke="#2B221B"
                        strokeWidth={1.1}
                      />
                      <circle
                        cx={yard.cx}
                        cy={yard.cy}
                        r={21.5}
                        fill="none"
                        stroke={spec.light}
                        strokeOpacity={0.55}
                        strokeWidth={0.7}
                      />
                      {yard.spots.map(([sx, sy], i) => (
                        <circle
                          key={i}
                          cx={sx}
                          cy={sy}
                          r={6.2}
                          fill={spec.dark}
                          fillOpacity={0.48}
                          stroke="#FAF6ED"
                          strokeWidth={1.1}
                        />
                      ))}
                    </g>
                  );
                })}

                {/* Colored Home Stretches */}
                <rect x={10} y={70} width={50} height={10} fill={PIECE_COLORS.cobalt.main} />
                <rect x={70} y={10} width={10} height={50} fill={PIECE_COLORS.emerald.main} />
                <rect x={90} y={70} width={50} height={10} fill={PIECE_COLORS.crimson.main} />
                <rect x={70} y={90} width={10} height={50} fill={PIECE_COLORS.amber.main} />

                {/* Colored Start Tiles */}
                <rect x={10} y={60} width={10} height={10} fill={PIECE_COLORS.cobalt.main} />
                <rect x={80} y={10} width={10} height={10} fill={PIECE_COLORS.emerald.main} />
                <rect x={130} y={80} width={10} height={10} fill={PIECE_COLORS.crimson.main} />
                <rect x={60} y={130} width={10} height={10} fill={PIECE_COLORS.amber.main} />

                {/* Safe Star Tile tinting */}
                {rules.safeStars &&
                  starCoords.map(([r, c], i) => (
                    <g key={`star-${i}`}>
                      <rect
                        x={c * 10}
                        y={r * 10}
                        width={10}
                        height={10}
                        fill="#EFE5CE"
                      />
                      <polygon
                        points={(() => {
                          const cx = c * 10 + 5;
                          const cy = r * 10 + 5;
                          const pts: string[] = [];
                          for (let k = 0; k < 10; k++) {
                            const rad = k % 2 === 0 ? 3.4 : 1.55;
                            const ang = -Math.PI / 2 + (k * Math.PI) / 5;
                            pts.push(`${(cx + rad * Math.cos(ang)).toFixed(2)},${(cy + rad * Math.sin(ang)).toFixed(2)}`);
                          }
                          return pts.join(' ');
                        })()}
                        fill="#C89B22"
                        fillOpacity={0.78}
                      />
                    </g>
                  ))}

                {/* Crisp Grid Lines for Cross Arms */}
                <g stroke="#2C231C" strokeWidth={0.65}>
                  {[0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 13, 14].map((idx) => (
                    <g key={`grid-${idx}`}>
                      <line x1={60} y1={idx * 10} x2={90} y2={idx * 10} />
                      <line x1={idx * 10} y1={60} x2={idx * 10} y2={90} />
                    </g>
                  ))}
                  {[6, 7, 8, 9].map((idx) => (
                    <g key={`line-${idx}`}>
                      <line x1={idx * 10} y1={0} x2={idx * 10} y2={150} />
                      <line x1={0} y1={idx * 10} x2={150} y2={idx * 10} />
                    </g>
                  ))}
                </g>

                {/* Directional arrows on Start & Home Entry tiles */}
                <g fill="#FFFFFF" fillOpacity={0.9}>
                  {/* Blue start right arrow at (6,1) */}
                  <polygon points="13,63.2 17.5,65 13,66.8" />
                  {/* Green start down arrow at (1,8) */}
                  <polygon points="83.2,13 85,17.5 86.8,13" />
                  {/* Red start left arrow at (8,13) */}
                  <polygon points="137,83.2 132.5,85 137,86.8" />
                  {/* Yellow start up arrow at (13,6) */}
                  <polygon points="63.2,137 65,132.5 66.8,137" />
                </g>
                <g fillOpacity={0.85}>
                  {/* Home entry pointers */}
                  <polygon points="3,73.2 7.5,75 3,76.8" fill={PIECE_COLORS.cobalt.main} />
                  <polygon points="73.2,3 75,7.5 76.8,3" fill={PIECE_COLORS.emerald.main} />
                  <polygon points="147,73.2 142.5,75 147,76.8" fill={PIECE_COLORS.crimson.main} />
                  <polygon points="73.2,147 75,142.5 76.8,147" fill={PIECE_COLORS.amber.main} />
                </g>

                {/* Center 4-Triangle Finish Jewel */}
                <g stroke="#2C231C" strokeWidth={0.85}>
                  <polygon points="60,60 90,60 75,75" fill={PIECE_COLORS.emerald.main} />
                  <polygon points="90,60 90,90 75,75" fill={PIECE_COLORS.crimson.main} />
                  <polygon points="90,90 60,90 75,75" fill={PIECE_COLORS.amber.main} />
                  <polygon points="60,90 60,60 75,75" fill={PIECE_COLORS.cobalt.main} />
                </g>

                {/* Outer board border */}
                <rect x={0.4} y={0.4} width={149.2} height={149.2} fill="none" stroke="#2B221B" strokeWidth={0.9} />

                {/* Interactive Conical Pawns */}
                {renderedPawns.map((p) => (
                  <LudoPawnSVG
                    key={p.key}
                    x={p.x}
                    y={p.y}
                    spec={PIECE_COLORS[p.color]}
                    scale={p.scale}
                    movable={p.movable}
                    onClick={() => handlePawnTap(p.pawnId)}
                  />
                ))}
              </svg>
            </div>
          </div>
        </div>

        {/* Active player dice & action bar — fixed height so the board never jumps */}
        <div
          className="player-tray ludo-action-bar active-turn"
          style={{
            borderColor: activeSpec.main,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, flex: 1, minWidth: 0 }}>
            <TactileDie
              value={state.diceValue ?? displayDie}
              rolling={isRolling}
              disabled={state.phase !== 'rolling' || isRolling || Boolean(hopOverride)}
              accentColor={activeSpec.main}
              onRoll={handleRollDice}
            />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="player-tray-name-row" style={{ gap: 6 }}>
                <span
                  className="player-dot"
                  style={{
                    width: 14,
                    height: 14,
                    background: activeSpec.main,
                    border: `1.5px solid ${activeSpec.stroke}`,
                  }}
                />
                <span className="player-tray-name" style={{ fontSize: '0.92rem' }}>
                  {activePlayer.name}
                </span>
                {rules.safeStars && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      fontSize: '0.7rem',
                      color: 'var(--ink-muted)',
                      fontWeight: 600,
                      flexShrink: 0,
                    }}
                  >
                    <Star size={10} fill="#C89B22" color="#C89B22" />
                    Seguras
                  </span>
                )}
              </div>
              <p
                className="status-strip-text"
                style={{
                  margin: '2px 0 0',
                  fontSize: '0.8rem',
                  color: 'var(--ink-muted)',
                  lineHeight: 1.24,
                  height: 32,
                }}
              >
                {state.bannerMessage}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn-primary"
            disabled={state.phase !== 'rolling' || isRolling || Boolean(hopOverride)}
            onClick={handleRollDice}
            style={{
              padding: '10px 14px',
              minWidth: 88,
              fontSize: '0.88rem',
              flexShrink: 0,
              opacity: state.phase !== 'rolling' ? 0.45 : 1,
            }}
          >
            <Dices size={17} />
            Rolar
          </button>
        </div>
      </main>

      {/* First place prompt in 3-4 player Ludo */}
      {firstPlacePrompt !== null && state.phase !== 'finished' && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="parchment-panel modal-card" style={{ maxWidth: 380, textAlign: 'center' }}>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.45rem' }}>
              {state.players[firstPlacePrompt].name} chegou em 1º lugar!
            </h2>
            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--ink-muted)' }}>
              Os demais jogadores querem continuar disputando o 2º lugar ou encerrar a partida agora?
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => setFirstPlacePrompt(null)}
              >
                Continuar pelo 2º lugar
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleEndAfterFirstPlace}
              >
                Encerrar e ver pódio
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmRestart && (
        <div className="modal-backdrop" onClick={() => setConfirmRestart(false)} role="dialog" aria-modal="true">
          <div className="parchment-panel modal-card" style={{ maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.35rem' }}>
              Reiniciar Ludo?
            </h2>
            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--ink-muted)' }}>
              Todos os peões voltarão para as bases iniciais.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button type="button" className="btn-secondary" onClick={() => setConfirmRestart(false)}>
                Cancelar
              </button>
              <button type="button" className="btn-primary" onClick={handleRestartConfirmed}>
                Reiniciar
              </button>
            </div>
          </div>
        </div>
      )}

      {state.phase === 'finished' && (
        <VictoryModal
          title={`${state.players[state.rankings[0]].name} venceu o Ludo!`}
          subtitle="Todos os 4 peões completaram a volta até o centro."
          winnerColor={state.players[state.rankings[0]].color}
          rankings={state.rankings.map((pIdx, placeIdx) => ({
            name: state.players[pIdx].name,
            color: state.players[pIdx].color,
            place: placeIdx + 1,
          }))}
          onRematch={handleRestartConfirmed}
          onChangeSetup={onChangeSetup}
          onGoHome={onBack}
        />
      )}
    </div>
  );
}
