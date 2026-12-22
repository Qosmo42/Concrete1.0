import { useEffect, useMemo, useState } from 'react';
import type { PieceSymbol, Square } from 'chess.js';
import { Clock, Flag, Handshake } from 'lucide-react';
import type { MatchConfig } from '../types';
import { PIECE_COLORS } from '../constants/colors';
import {
  applyChessMove,
  createInitialChessState,
  getChessLegalTargets,
  getChessSnapshot,
  undoChessMove,
  type ChessGameState,
} from '../engines/chess';
import { ChessPieceSVG } from '../components/ChessPieceSVG';
import { GameTopBar } from '../components/GameTopBar';
import { VictoryModal } from '../components/VictoryModal';
import { playCapture, playCheck, playSpecial, playVictory, playWoodTap } from '../utils/sound';

interface ChessGameProps {
  config: MatchConfig;
  initialState?: ChessGameState | null;
  soundOn: boolean;
  onStateChange: (state: ChessGameState) => void;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onOpenRules: () => void;
  onBack: () => void;
  onChangeSetup: () => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function ChessGame({
  config,
  initialState,
  soundOn,
  onStateChange,
  onToggleSound,
  onOpenSettings,
  onOpenRules,
  onBack,
  onChangeSetup,
}: ChessGameProps) {
  const rules = config.rules.chess;
  const [state, setState] = useState<ChessGameState>(() => initialState ?? createInitialChessState());
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [clocks, setClocks] = useState<[number, number]>(() => [
    rules.timeControlMinutes * 60,
    rules.timeControlMinutes * 60,
  ]);
  const [confirmRestart, setConfirmRestart] = useState(false);

  const snapshot = useMemo(() => getChessSnapshot(state), [state]);
  const legalTargets = useMemo(
    () => (selectedSquare ? getChessLegalTargets(state, selectedSquare) : []),
    [state, selectedSquare],
  );

  useEffect(() => {
    onStateChange(state);
  }, [state, onStateChange]);

  // Countdown clock when timed game is active
  useEffect(() => {
    if (rules.timeControlMinutes === 0 || state.status !== 'playing' || state.moves.length === 0) {
      return;
    }
    const id = window.setInterval(() => {
      setClocks((prev) => {
        const next: [number, number] = [prev[0], prev[1]];
        next[snapshot.turn] = Math.max(0, next[snapshot.turn] - 1);
        if (next[snapshot.turn] === 0) {
          const winner: 0 | 1 = snapshot.turn === 0 ? 1 : 0;
          setState((s) => ({
            ...s,
            status: 'timeout',
            winner,
            statusDetail: `Tempo esgotado para ${config.players[snapshot.turn].name}!`,
          }));
          playVictory();
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [rules.timeControlMinutes, state.status, state.moves.length, snapshot.turn, config.players]);

  const p0Spec = PIECE_COLORS[config.players[0].color];
  const p1Spec = PIECE_COLORS[config.players[1].color];
  const flipped = rules.flipBoardEachTurn && snapshot.turn === 1;

  function executeMove(from: Square, to: Square, promotion?: PieceSymbol) {
    const res = applyChessMove(state, from, to, promotion);
    if (!res) return;

    setState(res.nextState);
    setSelectedSquare(null);
    setPendingPromotion(null);

    if (res.nextState.status === 'checkmate') {
      playVictory();
    } else if (res.nextState.status !== 'playing') {
      playSpecial();
    } else {
      const nextSnap = getChessSnapshot(res.nextState);
      if (nextSnap.inCheck) {
        playCheck();
      } else if (res.move.promotion) {
        playSpecial();
      } else if (res.move.captured) {
        playCapture();
      } else {
        playWoodTap(snapshot.turn === 0 ? 1.05 : 0.94);
      }
    }
  }

  function handleSquareTap(square: Square, rowIdx: number, colIdx: number) {
    if (state.status !== 'playing') return;

    const cell = snapshot.board[rowIdx][colIdx];
    const activeChessColor = snapshot.turn === 0 ? 'w' : 'b';

    if (selectedSquare) {
      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }
      const target = legalTargets.find((t) => t.to === square);
      if (target) {
        if (target.isPromotion) {
          setPendingPromotion({ from: selectedSquare, to: square });
          return;
        }
        executeMove(selectedSquare, square);
        return;
      }
    }

    if (cell && cell.color === activeChessColor) {
      setSelectedSquare(square);
      playWoodTap(1.22);
    } else {
      setSelectedSquare(null);
    }
  }

  function handleUndo() {
    if (!rules.allowUndo || state.moves.length === 0) return;
    playWoodTap(0.85);
    setState((s) => undoChessMove(s));
    setSelectedSquare(null);
    setPendingPromotion(null);
  }

  function handleRestartConfirmed() {
    playWoodTap(1.0);
    setState(createInitialChessState());
    setClocks([rules.timeControlMinutes * 60, rules.timeControlMinutes * 60]);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setConfirmRestart(false);
  }

  function handleResign() {
    if (state.status !== 'playing') return;
    const loser = snapshot.turn;
    const winner: 0 | 1 = loser === 0 ? 1 : 0;
    playVictory();
    setState((s) => ({
      ...s,
      status: 'resigned',
      winner,
      statusDetail: `${config.players[loser].name} desistiu da partida.`,
    }));
  }

  function handleAgreeDraw() {
    if (state.status !== 'playing') return;
    playSpecial();
    setState((s) => ({
      ...s,
      status: 'draw_agreed',
      winner: null,
      statusDetail: 'Empate combinado entre os jogadores.',
    }));
  }

  const topPlayerIdx: 0 | 1 = flipped ? 0 : 1;
  const bottomPlayerIdx: 0 | 1 = flipped ? 1 : 0;

  function renderTray(pIdx: 0 | 1) {
    const player = config.players[pIdx];
    const spec = pIdx === 0 ? p0Spec : p1Spec;
    const oppSpec = pIdx === 0 ? p1Spec : p0Spec;
    const isActive = state.status === 'playing' && snapshot.turn === pIdx;
    const captured = snapshot.capturedBy[pIdx];
    const adv = pIdx === 0 ? snapshot.materialDiff : -snapshot.materialDiff;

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
              {isActive && <span className="turn-chip">Sua vez</span>}
            </div>
            <div className="player-tray-subrow">
              {captured.length > 0 ? (
                <>
                  {captured.slice(0, 12).map((p, i) => (
                    <span key={`${p}-${i}`} style={{ width: 15, height: 15, flexShrink: 0, display: 'inline-block' }}>
                      <ChessPieceSVG type={p} spec={oppSpec} size={15} />
                    </span>
                  ))}
                  {adv > 0 && (
                    <span style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--parlor-green-dark)', marginLeft: 4 }}>
                      +{adv}
                    </span>
                  )}
                </>
              ) : (
                <span style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', opacity: 0.72 }}>
                  {spec.name}
                </span>
              )}
            </div>
          </div>
        </div>

        {rules.timeControlMinutes > 0 && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 10px',
              borderRadius: 9,
              background: isActive ? '#0E5A30' : '#E9DEC8',
              color: isActive ? '#FFFFFF' : 'var(--ink-espresso)',
              fontWeight: 800,
              fontVariantNumeric: 'tabular-nums',
              fontSize: '0.92rem',
              flexShrink: 0,
            }}
          >
            <Clock size={14} />
            {formatClock(clocks[pIdx])}
          </div>
        )}
      </div>
    );
  }

  const rowOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const colOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div className="game-screen">
      <GameTopBar
        game="chess"
        soundOn={soundOn}
        showUndo={rules.allowUndo}
        canUndo={state.moves.length > 0}
        onBack={onBack}
        onUndo={handleUndo}
        onOpenSettings={onOpenSettings}
        onOpenRules={onOpenRules}
        onToggleSound={onToggleSound}
        onRestart={() => (state.moves.length > 0 ? setConfirmRestart(true) : handleRestartConfirmed())}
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
                    const square = `${FILES[c]}${RANKS[r]}` as Square;
                    const isDark = (r + c) % 2 === 1;
                    const cell = snapshot.board[r][c];
                    const isSelected = selectedSquare === square;
                    const target = rules.showLegalMoves
                      ? legalTargets.find((t) => t.to === square)
                      : undefined;
                    const isLastMove =
                      snapshot.lastMove?.from === square || snapshot.lastMove?.to === square;
                    const isKingCheck = snapshot.kingInCheckSquare === square;

                    let bg = isDark ? '#146938' : '#FAF6ED';
                    if (isLastMove) {
                      bg = isDark ? '#2D8544' : '#F4E5A4';
                    }
                    if (isSelected) {
                      bg = isDark ? '#2A9151' : '#F2D874';
                    }

                    return (
                      <button
                        key={square}
                        type="button"
                        onClick={() => handleSquareTap(square, r, c)}
                        aria-label={`Casa ${square}${cell ? ` com peça` : ''}`}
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
                          boxShadow: isKingCheck
                            ? 'inset 0 0 0 3px #E53935, inset 0 0 18px rgba(229,57,53,0.75)'
                            : undefined,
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
                              color: isDark ? 'rgba(250,246,237,0.78)' : 'rgba(20,105,56,0.78)',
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
                              color: isDark ? 'rgba(250,246,237,0.78)' : 'rgba(20,105,56,0.78)',
                              pointerEvents: 'none',
                            }}
                          >
                            {FILES[c]}
                          </span>
                        )}

                        {target && !target.isCapture && (
                          <span
                            style={{
                              width: '30%',
                              height: '30%',
                              borderRadius: '50%',
                              background: isDark ? 'rgba(250, 246, 237, 0.55)' : 'rgba(14, 90, 48, 0.42)',
                              pointerEvents: 'none',
                            }}
                          />
                        )}

                        {target && target.isCapture && (
                          <span
                            style={{
                              position: 'absolute',
                              inset: '6%',
                              borderRadius: '50%',
                              border: `3.5px solid ${isDark ? '#F5D55B' : '#D42E2E'}`,
                              pointerEvents: 'none',
                            }}
                          />
                        )}

                        {cell && (
                          <span
                            style={{
                              width: '100%',
                              height: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              transform: isSelected ? 'translateY(-4%) scale(1.07)' : undefined,
                              transition: 'transform 0.14s ease',
                            }}
                          >
                            <ChessPieceSVG
                              type={cell.type}
                              spec={cell.color === 'w' ? p0Spec : p1Spec}
                            />
                          </span>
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
          className={`status-strip ${snapshot.inCheck && state.status === 'playing' ? 'alert' : ''}`}
          style={{ justifyContent: 'space-between', gap: 10 }}
        >
          <span className="status-strip-text" style={{ textAlign: 'left', flex: 1 }}>
            {snapshot.inCheck && state.status === 'playing'
              ? `Xeque em ${config.players[snapshot.turn].name}!`
              : state.moves.length === 0
                ? `${config.players[0].name} começa jogando`
                : `Lance ${state.moves.length}: ${snapshot.lastMove?.san ?? ''}`}
          </span>

          {state.status === 'playing' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                onClick={handleAgreeDraw}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 9px',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.16)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                }}
                title="Combinar empate"
              >
                <Handshake size={14} />
                Empate
              </button>
              <button
                type="button"
                onClick={handleResign}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 9px',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.16)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                }}
                title="Desistir da partida"
              >
                <Flag size={14} />
                Desistir
              </button>
            </div>
          )}
        </div>
      </main>

      {/* Promotion Picker Modal */}
      {pendingPromotion && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Promover peão">
          <div className="parchment-panel modal-card" style={{ maxWidth: 360, textAlign: 'center' }}>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.35rem' }}>
              Promover peão
            </h2>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-muted)' }}>
              Escolha a nova peça para {config.players[snapshot.turn].name}:
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
              {(
                [
                  ['q', 'Rainha'],
                  ['r', 'Torre'],
                  ['b', 'Bispo'],
                  ['n', 'Cavalo'],
                ] as const
              ).map(([sym, label]) => (
                <button
                  key={sym}
                  type="button"
                  className="btn-secondary"
                  style={{ flexDirection: 'column', padding: '10px 4px', gap: 4 }}
                  onClick={() => executeMove(pendingPromotion.from, pendingPromotion.to, sym)}
                >
                  <ChessPieceSVG type={sym} spec={snapshot.turn === 0 ? p0Spec : p1Spec} size={44} />
                  <span style={{ fontSize: '0.76rem' }}>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Restart confirmation */}
      {confirmRestart && (
        <div className="modal-backdrop" onClick={() => setConfirmRestart(false)} role="dialog" aria-modal="true">
          <div className="parchment-panel modal-card" style={{ maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.35rem' }}>
              Reiniciar partida?
            </h2>
            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--ink-muted)' }}>
              Os lances atuais do Xadrez serão apagados para começar do início.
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

      {/* End of Game Modal */}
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
