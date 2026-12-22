import { useEffect, useMemo, useState } from 'react';
import { Crown, Handshake } from 'lucide-react';
import type { MatchConfig, PieceColorSpec } from '../types';
import { PIECE_COLORS } from '../constants/colors';
import {
  applyCheckersMove,
  createInitialCheckersState,
  getCheckersLegalMoves,
  hasMandatoryCapture,
  samePos,
  undoCheckersMove,
  type CheckersGameState,
  type Pos,
} from '../engines/checkers';
import { GameTopBar } from '../components/GameTopBar';
import { VictoryModal } from '../components/VictoryModal';
import { playCapture, playSpecial, playVictory, playWoodTap } from '../utils/sound';

interface CheckersGameProps {
  config: MatchConfig;
  initialState?: CheckersGameState | null;
  soundOn: boolean;
  onStateChange: (state: CheckersGameState) => void;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onOpenRules: () => void;
  onBack: () => void;
  onChangeSetup: () => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

function CheckerDisc({
  spec,
  isKing,
  isSelected,
  isMustMove,
  isPendingRemove,
}: {
  spec: PieceColorSpec;
  isKing: boolean;
  isSelected: boolean;
  isMustMove: boolean;
  isPendingRemove: boolean;
}) {
  return (
    <div
      style={{
        position: 'relative',
        width: '82%',
        height: '82%',
        borderRadius: '50%',
        background: `radial-gradient(circle at 34% 28%, ${spec.light} 0%, ${spec.main} 58%, ${spec.dark} 100%)`,
        border: `2.5px solid ${spec.stroke}`,
        boxShadow: isSelected
          ? `0 0 0 3px #EBBF2E, 0 8px 14px rgba(0, 0, 0, 0.48), inset 0 2px 3px rgba(255,255,255,0.4)`
          : isMustMove
            ? `0 0 0 2.5px #FCE068, 0 4px 8px rgba(0,0,0,0.42), inset 0 2px 3px rgba(255,255,255,0.38)`
            : `0 4px 6px rgba(15, 10, 4, 0.46), inset 0 2px 3px rgba(255,255,255,0.36)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transform: isSelected ? 'translateY(-6%) scale(1.07)' : undefined,
        opacity: isPendingRemove ? 0.42 : 1,
        transition: 'transform 0.14s ease, box-shadow 0.14s ease, opacity 0.2s ease',
      }}
    >
      {/* Classic turned concentric ridge */}
      <div
        style={{
          width: '70%',
          height: '70%',
          borderRadius: '50%',
          border: `2px solid ${spec.ring}`,
          opacity: 0.65,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {isKing && (
          <Crown
            size="70%"
            strokeWidth={2.4}
            color="#FCE068"
            fill="#EBBF2E"
            style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.55))' }}
          />
        )}
      </div>

      {isPendingRemove && (
        <span
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FFFFFF',
            fontWeight: 900,
            fontSize: '1.1rem',
            textShadow: '0 1px 4px rgba(0,0,0,0.8)',
          }}
        >
          ×
        </span>
      )}
    </div>
  );
}

export function CheckersGame({
  config,
  initialState,
  soundOn,
  onStateChange,
  onToggleSound,
  onOpenSettings,
  onOpenRules,
  onBack,
  onChangeSetup,
}: CheckersGameProps) {
  const rules = config.rules.checkers;
  const [state, setState] = useState<CheckersGameState>(
    () => initialState ?? createInitialCheckersState(),
  );
  const [selected, setSelected] = useState<Pos | null>(null);
  const [confirmRestart, setConfirmRestart] = useState(false);

  const legalMoves = useMemo(() => getCheckersLegalMoves(state, rules), [state, rules]);
  const mandatoryNow = useMemo(() => hasMandatoryCapture(state, rules), [state, rules]);

  // Keep mid-chain piece automatically selected
  const activeSelected = state.activeChain ? state.activeChain.current : selected;

  const destinationsForSelected = useMemo(() => {
    if (!activeSelected) return [];
    return legalMoves.filter((m) => samePos(m.from, activeSelected));
  }, [legalMoves, activeSelected]);

  const movableOrigins = useMemo(() => {
    const set = new Set<string>();
    for (const m of legalMoves) {
      set.add(`${m.from.r},${m.from.c}`);
    }
    return set;
  }, [legalMoves]);

  // Clear selection cleanly if mid-game rule changes invalidate the selected piece
  useEffect(() => {
    if (selected && !state.activeChain && !movableOrigins.has(`${selected.r},${selected.c}`)) {
      setSelected(null);
    }
  }, [selected, state.activeChain, movableOrigins]);

  useEffect(() => {
    onStateChange(state);
  }, [state, onStateChange]);

  const p0Spec = PIECE_COLORS[config.players[0].color];
  const p1Spec = PIECE_COLORS[config.players[1].color];
  const flipped = rules.flipBoardEachTurn && state.turn === 1;

  function handleSquareTap(r: number, c: number) {
    if (state.status !== 'playing') return;
    const pos: Pos = { r, c };

    if (activeSelected) {
      const targetMove = destinationsForSelected.find((m) => samePos(m.to, pos));
      if (targetMove) {
        const res = applyCheckersMove(state, activeSelected, pos, rules);
        if (res) {
          setState(res.nextState);
          setSelected(res.chainContinues ? pos : null);
          if (res.nextState.status === 'won') {
            playVictory();
          } else if (res.didPromote) {
            playSpecial();
          } else if (res.didCapture) {
            playCapture();
          } else {
            playWoodTap(state.turn === 0 ? 1.05 : 0.94);
          }
        }
        return;
      }
    }

    // Cannot deselect or pick another piece while mid-capture chain
    if (state.activeChain) return;

    const piece = state.board[r][c];
    if (piece && piece.owner === state.turn && movableOrigins.has(`${r},${c}`)) {
      setSelected(activeSelected && samePos(activeSelected, pos) ? null : pos);
      playWoodTap(1.22);
    } else {
      setSelected(null);
    }
  }

  function handleUndo() {
    if (!rules.allowUndo || state.history.length === 0) return;
    playWoodTap(0.85);
    setState((s) => undoCheckersMove(s));
    setSelected(null);
  }

  function handleRestartConfirmed() {
    playWoodTap(1.0);
    setState(createInitialCheckersState());
    setSelected(null);
    setConfirmRestart(false);
  }

  function handleAgreeDraw() {
    if (state.status !== 'playing') return;
    playSpecial();
    setState((s) => ({
      ...s,
      status: 'draw',
      winner: null,
      statusDetail: 'Empate combinado entre os jogadores.',
      activeChain: null,
    }));
  }

  const pieceCounts: [number, number] = [0, 0];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (p) pieceCounts[p.owner]++;
    }
  }

  const topPlayerIdx: 0 | 1 = flipped ? 0 : 1;
  const bottomPlayerIdx: 0 | 1 = flipped ? 1 : 0;

  function renderTray(pIdx: 0 | 1) {
    const player = config.players[pIdx];
    const spec = pIdx === 0 ? p0Spec : p1Spec;
    const isActive = state.status === 'playing' && state.turn === pIdx;

    return (
      <div className={`player-tray ${isActive ? 'active-turn' : ''}`}>
        <div className="player-tray-left">
          <span
            className="player-dot"
            style={{
              background: `radial-gradient(circle at 30% 30%, ${spec.light}, ${spec.main} 70%, ${spec.dark})`,
              border: `1.5px solid ${spec.stroke}`,
            }}
          />
          <div className="player-tray-name-row">
            <span className="player-tray-name">{player.name}</span>
            {isActive && <span className="turn-chip">Sua vez</span>}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-muted)', flexShrink: 0, whiteSpace: 'nowrap' }}>
          <span>{pieceCounts[pIdx]} peças</span>
          {state.capturedCount[pIdx] > 0 && (
            <span style={{ color: 'var(--parlor-green-dark)' }}>
              +{state.capturedCount[pIdx]}
            </span>
          )}
        </div>
      </div>
    );
  }

  const rowOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const colOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div className="game-screen">
      <GameTopBar
        game="checkers"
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
        {renderTray(topPlayerIdx)}

        <div className="board-sizer">
          <div className="wood-board-frame" style={{ width: '100%', height: '100%' }}>
            <div
              className="wood-board-inner"
              style={{
                padding: '3.2%',
                display: 'flex',
                flexDirection: 'column',
                background: '#FAF6ED',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: '100%',
                  border: '2px solid #0E5A30',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(8, minmax(0, 1fr))',
                  gridTemplateRows: 'repeat(8, minmax(0, 1fr))',
                }}
              >
                {rowOrder.map((r, visualRow) =>
                  colOrder.map((c, visualCol) => {
                    const isDark = (r + c) % 2 === 1;
                    const piece = state.board[r][c];
                    const pos: Pos = { r, c };
                    const isSel = activeSelected ? samePos(activeSelected, pos) : false;
                    const dest = destinationsForSelected.find((m) => samePos(m.to, pos));
                    const isLast =
                      (state.lastMove && samePos(state.lastMove.from, pos)) ||
                      (state.lastMove && samePos(state.lastMove.to, pos));
                    const isPendingRemove = Boolean(
                      state.activeChain?.capturedSoFar.some((cp) => samePos(cp, pos)),
                    );
                    const isMustMove =
                      mandatoryNow &&
                      !state.activeChain &&
                      piece?.owner === state.turn &&
                      movableOrigins.has(`${r},${c}`);

                    let bg = isDark ? '#146938' : '#FAF6ED';
                    if (isLast && isDark) bg = '#278246';
                    if (isSel) bg = '#2C9152';

                    return (
                      <button
                        key={`${r}-${c}`}
                        type="button"
                        onClick={() => handleSquareTap(r, c)}
                        aria-label={`Casa ${FILES[c]}${RANKS[r]}`}
                        style={{
                          position: 'relative',
                          width: '100%',
                          height: '100%',
                          minWidth: 0,
                          minHeight: 0,
                          overflow: 'hidden',
                          background: bg,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {visualCol === 0 && (
                          <span
                            style={{
                              position: 'absolute',
                              top: 2,
                              left: 3,
                              fontSize: 'clamp(8px, 1.8vw, 11px)',
                              fontWeight: 700,
                              lineHeight: 1,
                              color: isDark ? 'rgba(250,246,237,0.72)' : 'rgba(20,105,56,0.72)',
                              pointerEvents: 'none',
                            }}
                          >
                            {RANKS[r]}
                          </span>
                        )}
                        {visualRow === 7 && (
                          <span
                            style={{
                              position: 'absolute',
                              bottom: 2,
                              right: 3,
                              fontSize: 'clamp(8px, 1.8vw, 11px)',
                              fontWeight: 700,
                              lineHeight: 1,
                              color: isDark ? 'rgba(250,246,237,0.72)' : 'rgba(20,105,56,0.72)',
                              pointerEvents: 'none',
                            }}
                          >
                            {FILES[c]}
                          </span>
                        )}

                        {dest && (
                          <span
                            style={{
                              width: dest.isCapture ? '48%' : '34%',
                              height: dest.isCapture ? '48%' : '34%',
                              borderRadius: '50%',
                              background: dest.isCapture
                                ? 'rgba(235, 191, 46, 0.85)'
                                : 'rgba(250, 246, 237, 0.62)',
                              border: dest.isCapture ? '2.5px solid #FFFFFF' : undefined,
                              boxShadow: dest.isCapture ? '0 0 10px rgba(235,191,46,0.7)' : undefined,
                              pointerEvents: 'none',
                            }}
                          />
                        )}

                        {piece && (
                          <CheckerDisc
                            spec={piece.owner === 0 ? p0Spec : p1Spec}
                            isKing={piece.king}
                            isSelected={isSel}
                            isMustMove={isMustMove}
                            isPendingRemove={isPendingRemove}
                          />
                        )}
                      </button>
                    );
                  }),
                )}
              </div>
            </div>
          </div>
        </div>

        {renderTray(bottomPlayerIdx)}

        <div
          className={`status-strip ${mandatoryNow ? 'gold' : ''}`}
          style={{ justifyContent: 'space-between', gap: 10 }}
        >
          <span className="status-strip-text" style={{ textAlign: 'left', flex: 1 }}>
            {state.activeChain
              ? `Captura múltipla! Toque no próximo salto de ${config.players[state.turn].name}`
              : mandatoryNow
                ? `Captura obrigatória para ${config.players[state.turn].name}`
                : `Vez de ${config.players[state.turn].name} mover`}
          </span>

          {state.status === 'playing' && (
            <button
              type="button"
              onClick={handleAgreeDraw}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 9px',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.18)',
                fontSize: '0.78rem',
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              <Handshake size={14} />
              Empate
            </button>
          )}
        </div>
      </main>

      {confirmRestart && (
        <div className="modal-backdrop" onClick={() => setConfirmRestart(false)} role="dialog" aria-modal="true">
          <div className="parchment-panel modal-card" style={{ maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.35rem' }}>
              Reiniciar partida?
            </h2>
            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--ink-muted)' }}>
              O tabuleiro de Damas voltará à posição inicial.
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

      {state.status !== 'playing' && (
        <VictoryModal
          title={
            state.winner !== null
              ? `${config.players[state.winner].name} venceu!`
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
