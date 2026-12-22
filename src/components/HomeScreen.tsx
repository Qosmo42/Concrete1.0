import { BookOpen, Play, Trash2, Volume2, VolumeX } from 'lucide-react';
import type { GameId } from '../types';
import { GAME_META } from '../constants/colors';
import type { SavedMatch } from '../utils/storage';
import { BoardPreview } from './BoardPreviews';

interface HomeScreenProps {
  soundOn: boolean;
  onToggleSound: () => void;
  onOpenRules: () => void;
  onSelectGame: (game: GameId) => void;
  savedMatch: SavedMatch | null;
  onResumeSaved: () => void;
  onDiscardSaved: () => void;
}

const ORDERED_GAMES: GameId[] = ['chess', 'checkers', 'ludo', 'trilha'];

export function HomeScreen({
  soundOn,
  onToggleSound,
  onOpenRules,
  onSelectGame,
  savedMatch,
  onResumeSaved,
  onDiscardSaved,
}: HomeScreenProps) {
  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <header className="top-bar" style={{ maxWidth: 960, margin: '0 auto' }}>
        <button type="button" className="icon-btn" onClick={onOpenRules}>
          <BookOpen size={18} />
          Regras
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleSound}
          aria-label={soundOn ? 'Desativar sons' : 'Ativar sons'}
        >
          {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
          {soundOn ? 'Som ligado' : 'Mudo'}
        </button>
      </header>

      <main className="home-container">
        <div className="home-header">
          <div className="home-ribbon" aria-label="4 Jogos em 1">
            <span className="home-ribbon-accent">4 JOGOS</span>{' '}
            <span className="home-ribbon-white">EM 1</span>
          </div>
          <p className="home-subtitle">
            Escolha o tabuleiro na mesa, defina os jogadores e as cores e jogue direto neste aparelho.
          </p>
        </div>

        {savedMatch && (
          <div className="resume-banner">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--parlor-green-dark)' }}>
                Partida em andamento: {GAME_META[savedMatch.config.game].title}
              </span>
              <span style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                {savedMatch.config.players.map((p) => p.name).join(' vs ')}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn-primary"
                style={{ padding: '9px 16px', fontSize: '0.9rem' }}
                onClick={onResumeSaved}
              >
                <Play size={16} />
                Continuar
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '9px 10px' }}
                onClick={onDiscardSaved}
                aria-label="Descartar partida salva"
                title="Descartar partida salva"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        )}

        <section className="games-grid" aria-label="Escolha um jogo">
          {ORDERED_GAMES.map((game) => {
            const meta = GAME_META[game];
            return (
              <button
                key={game}
                type="button"
                className="game-tile"
                onClick={() => onSelectGame(game)}
              >
                <div className="game-tile-board">
                  <BoardPreview game={game} />
                </div>
                <div className="game-tile-footer">
                  <span className="parlor-badge game-tile-pill">{meta.title}</span>
                  <span className="game-tile-meta">{meta.playersLabel}</span>
                </div>
              </button>
            );
          })}
        </section>
      </main>
    </div>
  );
}
