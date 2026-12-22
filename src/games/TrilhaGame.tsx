import { useEffect, useMemo, useState } from 'react';
import { Feather, Shield } from 'lucide-react';
import type { MatchConfig } from '../types';
import { PIECE_COLORS } from '../constants/colors';
import {
  applyTrilhaMove,
  applyTrilhaPlace,
  applyTrilhaRemove,
  countOnBoard,
  createInitialTrilhaState,
  getRemovableNodes,
  getTrilhaEdges,
  getValidDestinations,
  isPlayerFlying,
  TRILHA_NODE_COORDS,
  undoTrilhaMove,
  type TrilhaGameState,
} from '../engines/trilha';
import { GameTopBar } from '../components/GameTopBar';
import { VictoryModal } from '../components/VictoryModal';
import { playCapture, playSpecial, playVictory, playWoodTap } from '../utils/sound';

interface TrilhaGameProps {
  config: MatchConfig;
  initialState?: TrilhaGameState | null;
  soundOn: boolean;
  onStateChange: (state: TrilhaGameState) => void;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onOpenRules: () => void;
  onBack: () => void;
  onChangeSetup: () => void;
}

function nodeToSvg(idx: number): [number, number] {
  const [gx, gy] = TRILHA_NODE_COORDS[idx];
  return [12 + gx * (76 / 6), 12 + gy * (76 / 6)];
}

export function TrilhaGame({
  config,
  initialState,
  soundOn,
  onStateChange,
  onToggleSound,
  onOpenSettings,
  onOpenRules,
  onBack,
  onChangeSetup,
}: TrilhaGameProps) {
  const rules = config.rules.trilha;
  const [state, setState] = useState<TrilhaGameState>(
    () => initialState ?? createInitialTrilhaState(rules),
  );
  const [selectedNode, setSelectedNode] = useState<number | null>(null);
  const [confirmRestart, setConfirmRestart] = useState(false);

  useEffect(() => {
    onStateChange(state);
  }, [state, onStateChange]);

  const edges = useMemo(() => getTrilhaEdges(rules), [rules]);

  const validDestinations = useMemo(() => {
    if (state.phase !== 'moving' || selectedNode === null) return [];
    return getValidDestinations(state, selectedNode, rules);
  }, [state, selectedNode, rules]);

  const removableNodes = useMemo(() => {
    if (state.phase !== 'removing') return [];
    const opp: 0 | 1 = state.turn === 0 ? 1 : 0;
    return getRemovableNodes(state.board, opp, rules);
  }, [state, rules]);

  const p0Spec = PIECE_COLORS[config.players[0].color];
  const p1Spec = PIECE_COLORS[config.players[1].color];

  function handleNodeTap(node: number) {
    if (state.phase === 'finished') return;

    if (state.phase === 'removing') {
      if (!removableNodes.includes(node)) return;
      const next = applyTrilhaRemove(state, node, rules);
      if (next) {
        setState(next);
        setSelectedNode(null);
        if (next.phase === 'finished') {
          playVictory();
        } else {
          playCapture();
        }
      }
      return;
    }

    if (state.phase === 'placing') {
      if (state.board[node] !== null) return;
      const res = applyTrilhaPlace(state, node, rules);
      if (res) {
        setState(res.nextState);
        if (res.nextState.phase === 'finished') {
          playVictory();
        } else if (res.formedMill) {
          playSpecial();
        } else {
          playWoodTap(state.turn === 0 ? 1.08 : 0.94);
        }
      }
      return;
    }

    if (state.phase === 'moving') {
      if (selectedNode !== null && validDestinations.includes(node)) {
        const res = applyTrilhaMove(state, selectedNode, node, rules);
        if (res) {
          setState(res.nextState);
          setSelectedNode(null);
          if (res.nextState.phase === 'finished') {
            playVictory();
          } else if (res.formedMill) {
            playSpecial();
          } else {
            playWoodTap(state.turn === 0 ? 1.06 : 0.94);
          }
        }
        return;
      }

      if (state.board[node] === state.turn) {
        const dests = getValidDestinations(state, node, rules);
        if (dests.length > 0) {
          setSelectedNode((prev) => (prev === node ? null : node));
          playWoodTap(1.22);
        }
      } else {
        setSelectedNode(null);
      }
    }
  }

  function handleUndo() {
    if (!rules.allowUndo || state.history.length === 0) return;
    playWoodTap(0.85);
    setState((s) => undoTrilhaMove(s));
    setSelectedNode(null);
  }

  function handleRestartConfirmed() {
    playWoodTap(1.0);
    setState(createInitialTrilhaState(rules));
    setSelectedNode(null);
    setConfirmRestart(false);
  }

  function renderTray(pIdx: 0 | 1) {
    const player = config.players[pIdx];
    const spec = pIdx === 0 ? p0Spec : p1Spec;
    const isActive = state.phase !== 'finished' && state.turn === pIdx;
    const onBoard = countOnBoard(state.board, pIdx);
    const unplaced = state.unplaced[pIdx];
    const flying = isPlayerFlying(state, pIdx, rules);

    return (
      <div className={`player-tray tall ${isActive ? 'active-turn' : ''}`}>
        <div className="player-tray-left">
          <span
            className="player-dot"
            style={{
              background: `radial-gradient(circle at 30% 30%, ${spec.light}, ${spec.main} 70%, ${spec.dark})`,
              border: `1.5px solid ${spec.stroke}`,
            }}
          />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="player-tray-name-row">
              <span className="player-tray-name">{player.name}</span>
              {isActive && (
                <span className="turn-chip">
                  {state.phase === 'removing' ? 'Remova 1!' : 'Sua vez'}
                </span>
              )}
              {flying && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    height: 20,
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    padding: '0 7px',
                    borderRadius: 999,
                    background: '#FCE068',
                    color: '#4A3405',
                    flexShrink: 0,
                  }}
                >
                  <Feather size={11} />
                  Voo
                </span>
              )}
            </div>
            <div className="player-tray-subrow" style={{ gap: 3 }}>
              {unplaced > 0 ? (
                Array.from({ length: unplaced }).map((_, i) => (
                  <span
                    key={i}
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: '50%',
                      background: spec.main,
                      border: `1px solid ${spec.stroke}`,
                      flexShrink: 0,
                      display: 'inline-block',
                    }}
                  />
                ))
              ) : (
                <span style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', opacity: 0.78 }}>
                  {flying ? 'Voo livre ativo' : 'Fase de movimento'}
                </span>
              )}
            </div>
          </div>
        </div>

        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-muted)', textAlign: 'right', flexShrink: 0, whiteSpace: 'nowrap' }}>
          {unplaced > 0 ? (
            <span>Faltam {unplaced}</span>
          ) : (
            <span>{onBoard} peças</span>
          )}
        </div>
      </div>
    );
  }

  const activeName = config.players[state.turn].name;
  const oppName = config.players[state.turn === 0 ? 1 : 0].name;

  let statusText = '';
  if (state.phase === 'removing') {
    statusText = `Trilha formada! ${activeName}, toque em uma peça destacada de ${oppName} para remover.`;
  } else if (state.phase === 'placing') {
    statusText = `Fase de colocação — ${activeName}, toque em qualquer ponto vazio.`;
  } else if (state.phase === 'moving') {
    statusText = isPlayerFlying(state, state.turn, rules)
      ? `Modo Voo! ${activeName} pode saltar uma peça para qualquer ponto vazio.`
      : `Fase de movimento — ${activeName}, escolha uma peça e mova para um ponto vizinho.`;
  } else {
    statusText = state.statusDetail;
  }

  const opponentIdx: 0 | 1 = state.turn === 0 ? 1 : 0;

  return (
    <div className="game-screen">
      <GameTopBar
        game="trilha"
        soundOn={soundOn}
        showUndo={rules.allowUndo}
        canUndo={state.history.length > 0}
        onBack={onBack}
        onUndo={handleUndo}
        onOpenSettings={onOpenSettings}
        onOpenRules={onOpenRules}
        onToggleSound={onToggleSound}
        onRestart={() => (state.history.length > 0 ? setConfirmRestart(true) : handleRestartConfirmed())}
      />

      <main className="game-stage">
        {renderTray(1)}

        <div className="board-sizer">
          <div className="wood-board-frame" style={{ width: '100%', height: '100%' }}>
            <div className="wood-board-inner">
              <svg
                viewBox="0 0 100 100"
                style={{ width: '100%', height: '100%', display: 'block', userSelect: 'none' }}
              >
                <defs>
                  {[p0Spec, p1Spec].map((spec) => (
                    <radialGradient key={spec.id} id={`tr-${spec.id}`} cx="32%" cy="28%" r="72%">
                      <stop offset="0%" stopColor={spec.light} />
                      <stop offset="58%" stopColor={spec.main} />
                      <stop offset="100%" stopColor={spec.dark} />
                    </radialGradient>
                  ))}
                </defs>

                <rect width="100" height="100" fill="#FAF6ED" />

                {/* Subtle inner frame border mirroring the photo */}
                <rect
                  x="4.5"
                  y="4.5"
                  width="91"
                  height="91"
                  rx="2.5"
                  fill="none"
                  stroke="#14335E"
                  strokeOpacity="0.22"
                  strokeWidth="0.9"
                />

                {/* Double-stroked navy tracks matching classic Trilha board */}
                {edges.map(([a, b], i) => {
                  const [x1, y1] = nodeToSvg(a);
                  const [x2, y2] = nodeToSvg(b);
                  const isMillEdge =
                    state.lastMillNodes.includes(a) && state.lastMillNodes.includes(b);
                  return (
                    <g key={i}>
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={isMillEdge ? '#EBBF2E' : '#14335E'}
                        strokeWidth={isMillEdge ? 3.8 : 2.8}
                        strokeLinecap="round"
                      />
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke="#FAF6ED"
                        strokeOpacity={isMillEdge ? 0.5 : 0.72}
                        strokeWidth={0.7}
                        strokeLinecap="round"
                      />
                    </g>
                  );
                })}

                {/* Center subtle emblem */}
                <circle cx="50" cy="50" r="4.8" fill="none" stroke="#14335E" strokeOpacity="0.14" strokeWidth="0.9" />
                <circle cx="50" cy="50" r="1.5" fill="#14335E" fillOpacity="0.16" />

                {/* 24 Interactive Nodes */}
                {TRILHA_NODE_COORDS.map((_, idx) => {
                  const [cx, cy] = nodeToSvg(idx);
                  const owner = state.board[idx];
                  const isSel = selectedNode === idx;
                  const isValidDest = validDestinations.includes(idx);
                  const isPlaceable = state.phase === 'placing' && owner === null;
                  const isRemovable = state.phase === 'removing' && removableNodes.includes(idx);
                  const isProtected =
                    state.phase === 'removing' &&
                    owner === opponentIdx &&
                    !isRemovable;
                  const isInNewMill = state.lastMillNodes.includes(idx);
                  const isLast = state.lastMove?.to === idx;
                  const spec = owner === 0 ? p0Spec : owner === 1 ? p1Spec : null;

                  const isInteractive =
                    isPlaceable ||
                    isValidDest ||
                    isRemovable ||
                    (state.phase === 'moving' && owner === state.turn);
                  const nodeLabel = `Ponto ${idx + 1}${
                    owner === 0
                      ? `, peça de ${config.players[0].name}`
                      : owner === 1
                        ? `, peça de ${config.players[1].name}`
                        : ', vazio'
                  }`;

                  return (
                    <g
                      key={idx}
                      role={isInteractive ? 'button' : undefined}
                      tabIndex={isInteractive ? 0 : undefined}
                      aria-label={nodeLabel}
                      onClick={() => handleNodeTap(idx)}
                      onKeyDown={(e) => {
                        if (isInteractive && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          handleNodeTap(idx);
                        }
                      }}
                      style={{
                        cursor: isInteractive ? 'pointer' : 'default',
                      }}
                    >
                      {/* Base ring socket */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={3.5}
                        fill="#FAF6ED"
                        stroke="#14335E"
                        strokeWidth={1.7}
                      />

                      {/* Subtle guide dot for empty valid moves */}
                      {isValidDest && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={4.7}
                          fill="rgba(20, 105, 56, 0.25)"
                          stroke="#146938"
                          strokeWidth={1.5}
                        />
                      )}

                      {isPlaceable && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={2.1}
                          fill="#14335E"
                          fillOpacity={0.22}
                        />
                      )}

                      {/* Mill golden halo */}
                      {isInNewMill && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={6.7}
                          fill="none"
                          stroke="#EBBF2E"
                          strokeWidth={1.6}
                        />
                      )}

                      {/* Removable crimson target ring */}
                      {isRemovable && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={6.9}
                          fill="rgba(212, 46, 46, 0.2)"
                          stroke="#D42E2E"
                          strokeWidth={1.6}
                          style={{
                            animation: 'pulse-ring 0.95s ease-in-out infinite',
                            transformOrigin: `${cx}px ${cy}px`,
                          }}
                        />
                      )}

                      {/* Piece disc */}
                      {spec && (
                        <g
                          transform={isSel ? `translate(0, -1.1)` : undefined}
                          style={{ transition: 'transform 0.14s ease' }}
                        >
                          <circle cx={cx} cy={cy + 0.8} r={5.1} fill="rgba(16, 10, 4, 0.34)" />
                          <circle
                            cx={cx}
                            cy={cy}
                            r={5.0}
                            fill={`url(#tr-${spec.id})`}
                            stroke={isSel ? '#EBBF2E' : isLast ? '#146938' : spec.stroke}
                            strokeWidth={isSel ? 1.5 : 0.95}
                          />
                          <circle
                            cx={cx}
                            cy={cy}
                            r={3.3}
                            fill="none"
                            stroke={spec.ring}
                            strokeOpacity={0.65}
                            strokeWidth={0.75}
                          />
                        </g>
                      )}

                      {/* Protected shield hint when opponent has pieces in a mill */}
                      {isProtected && (
                        <g transform={`translate(${cx - 2.3}, ${cy - 2.3})`}>
                          <circle cx={2.3} cy={2.3} r={2.8} fill="rgba(255,255,255,0.85)" />
                          <Shield width={4.6} height={4.6} color="#14335E" strokeWidth={2.5} />
                        </g>
                      )}

                      {/* Generous touch target */}
                      <circle cx={cx} cy={cy} r={6.8} fill="transparent" />
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        </div>

        {renderTray(0)}

        <div className={`status-strip ${state.phase === 'removing' ? 'gold' : ''}`}>
          <span className="status-strip-text">{statusText}</span>
        </div>
      </main>

      {confirmRestart && (
        <div className="modal-backdrop" onClick={() => setConfirmRestart(false)} role="dialog" aria-modal="true">
          <div className="parchment-panel modal-card" style={{ maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.35rem' }}>
              Reiniciar Trilha?
            </h2>
            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--ink-muted)' }}>
              Todas as peças voltarão para a fase inicial de colocação.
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
          title={
            state.winner !== null
              ? `${config.players[state.winner].name} venceu a Trilha!`
              : 'Partida empatada'
          }
          subtitle={state.statusDetail}
          winnerColor={state.winner !== null ? config.players[state.winner].color : undefined}
          onRematch={handleRestartConfirmed}
          onChangeSetup={onChangeSetup}
          onGoHome={onBack}
        />
      )}
    </div>
  );
}
