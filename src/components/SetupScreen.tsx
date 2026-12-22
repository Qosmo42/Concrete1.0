import { useState } from 'react';
import { ArrowLeft, ArrowUpDown, BookOpen, ChevronDown, ChevronUp, Play } from 'lucide-react';
import type { AllRules, GameId, MatchConfig, PieceColorId, PlayerConfig } from '../types';
import {
  createDefaultPlayers,
  DEFAULT_RULES,
  GAME_COLOR_OPTIONS,
  GAME_META,
  PIECE_COLORS,
} from '../constants/colors';
import { BoardPreview } from './BoardPreviews';
import { GameRulesControls } from './GameRulesControls';
import { playWoodTap } from '../utils/sound';

interface SetupScreenProps {
  game: GameId;
  initialConfig?: MatchConfig | null;
  onBack: () => void;
  onOpenRules: (game: GameId) => void;
  onStartMatch: (config: MatchConfig) => void;
}

export function SetupScreen({
  game,
  initialConfig,
  onBack,
  onOpenRules,
  onStartMatch,
}: SetupScreenProps) {
  const isSameGame = initialConfig?.game === game;

  const [playerCount, setPlayerCount] = useState<number>(
    game === 'ludo' && isSameGame ? initialConfig.players.length : 2,
  );
  const [players, setPlayers] = useState<PlayerConfig[]>(() =>
    isSameGame ? initialConfig.players.map((p) => ({ ...p })) : createDefaultPlayers(game, 2),
  );
  const [rules, setRules] = useState<AllRules>(() =>
    isSameGame
      ? {
          chess: { ...initialConfig.rules.chess },
          checkers: { ...initialConfig.rules.checkers },
          ludo: { ...initialConfig.rules.ludo },
          trilha: { ...initialConfig.rules.trilha },
        }
      : {
          chess: { ...DEFAULT_RULES.chess },
          checkers: { ...DEFAULT_RULES.checkers },
          ludo: { ...DEFAULT_RULES.ludo },
          trilha: { ...DEFAULT_RULES.trilha },
        },
  );
  const [rulesExpanded, setRulesExpanded] = useState(false);

  const colorOptions = GAME_COLOR_OPTIONS[game];
  const meta = GAME_META[game];

  function handlePlayerCountChange(nextCount: number) {
    playWoodTap(1.1);
    setPlayerCount(nextCount);
    const defaults = createDefaultPlayers('ludo', nextCount);
    setPlayers((prev) =>
      defaults.map((def, i) => ({
        id: i,
        name: prev[i]?.name || def.name,
        color: def.color,
      })),
    );
  }

  function handleNameChange(index: number, name: string) {
    setPlayers((prev) => prev.map((p, i) => (i === index ? { ...p, name } : p)));
  }

  function handleColorPick(playerIndex: number, color: PieceColorId) {
    playWoodTap(1.05);
    setPlayers((prev) => {
      const next = prev.map((p) => ({ ...p }));
      const otherIdx = next.findIndex((p, i) => i !== playerIndex && p.color === color);
      if (otherIdx !== -1) {
        // Swap seamlessly so two players never share the same color
        next[otherIdx].color = next[playerIndex].color;
      }
      next[playerIndex].color = color;
      return next;
    });
  }

  function handleSwapOrder() {
    if (players.length !== 2) return;
    playWoodTap(0.95);
    setPlayers((prev) => [
      { ...prev[1], id: 0 },
      { ...prev[0], id: 1 },
    ]);
  }

  function handleStart() {
    playWoodTap(1.2);
    const cleanedPlayers = players.map((p, i) => ({
      ...p,
      id: i,
      name: p.name.trim() || `Jogador ${i + 1}`,
    }));
    onStartMatch({
      game,
      players: cleanedPlayers,
      rules,
    });
  }

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <header className="top-bar" style={{ maxWidth: 640, margin: '0 auto' }}>
        <button type="button" className="icon-btn" onClick={onBack}>
          <ArrowLeft size={18} />
          4 Jogos
        </button>
        <button type="button" className="icon-btn" onClick={() => onOpenRules(game)}>
          <BookOpen size={18} />
          Como jogar
        </button>
      </header>

      <main className="setup-container">
        <div className="parchment-panel setup-card">
          <div className="setup-header">
            <div className="setup-mini-board">
              <BoardPreview game={game} />
            </div>
            <div>
              <h1 className="setup-title">{meta.title}</h1>
              <p className="setup-desc">{meta.description}</p>
            </div>
          </div>

          {game === 'ludo' && (
            <div>
              <p className="section-label">Quantas pessoas vão jogar?</p>
              <div className="segmented-group">
                {[2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    className={`segmented-btn ${playerCount === count ? 'active' : ''}`}
                    onClick={() => handlePlayerCountChange(count)}
                  >
                    {count} jogadores
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <p className="section-label" style={{ margin: 0 }}>
                Jogadores e cores
              </p>
              {players.length === 2 && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '6px 11px', fontSize: '0.8rem', borderRadius: 9 }}
                  onClick={handleSwapOrder}
                >
                  <ArrowUpDown size={14} />
                  Inverter ordem
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {players.map((player, idx) => {
                const spec = PIECE_COLORS[player.color];
                const roleTag =
                  game === 'ludo'
                    ? spec.name
                    : idx === 0
                      ? 'Começa jogando'
                      : 'Segundo turno';

                return (
                  <div key={idx} className="player-row">
                    <div className="player-row-top">
                      <span
                        className="player-dot"
                        style={{
                          background: `radial-gradient(circle at 30% 30%, ${spec.light}, ${spec.main} 70%, ${spec.dark})`,
                          border: `1.5px solid ${spec.stroke}`,
                        }}
                      />
                      <input
                        type="text"
                        maxLength={18}
                        className="player-input"
                        value={player.name}
                        onChange={(e) => handleNameChange(idx, e.target.value)}
                        placeholder={`Jogador ${idx + 1}`}
                        aria-label={`Nome do Jogador ${idx + 1}`}
                      />
                      <span className="player-role-tag">{roleTag}</span>
                    </div>

                    <div className="color-swatches" role="radiogroup" aria-label={`Cor de ${player.name}`}>
                      {colorOptions.map((cId) => {
                        const cSpec = PIECE_COLORS[cId];
                        const isSelected = player.color === cId;
                        return (
                          <button
                            key={cId}
                            type="button"
                            className={`color-swatch ${isSelected ? 'selected' : ''}`}
                            aria-pressed={isSelected}
                            onClick={() => handleColorPick(idx, cId)}
                          >
                            <span
                              className="swatch-chip"
                              style={{ background: cSpec.main, borderColor: cSpec.stroke }}
                            />
                            {cSpec.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rules-box">
            <button
              type="button"
              className="rules-toggle-header"
              onClick={() => setRulesExpanded((v) => !v)}
              aria-expanded={rulesExpanded}
            >
              <span>Opções e regras da partida</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--parlor-green)' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                  {rulesExpanded ? 'Ocultar' : 'Personalizar'}
                </span>
                {rulesExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </span>
            </button>

            {rulesExpanded && (
              <div className="rules-list">
                <GameRulesControls game={game} rules={rules} mode="setup" onChange={setRules} />
              </div>
            )}
          </div>

          <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={handleStart}>
            <Play size={19} />
            Começar partida
          </button>
        </div>
      </main>
    </div>
  );
}
