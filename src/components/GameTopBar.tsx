import { ArrowLeft, BookOpen, RotateCcw, Settings, Undo2, Volume2, VolumeX } from 'lucide-react';
import { GAME_META } from '../constants/colors';
import type { GameId } from '../types';

interface GameTopBarProps {
  game: GameId;
  soundOn: boolean;
  canUndo?: boolean;
  showUndo?: boolean;
  onBack: () => void;
  onUndo?: () => void;
  onOpenSettings: () => void;
  onOpenRules: () => void;
  onToggleSound: () => void;
  onRestart: () => void;
}

export function GameTopBar({
  game,
  soundOn,
  canUndo = false,
  showUndo = false,
  onBack,
  onUndo,
  onOpenSettings,
  onOpenRules,
  onToggleSound,
  onRestart,
}: GameTopBarProps) {
  return (
    <header className="top-bar game-top-bar" style={{ maxWidth: 720, margin: '0 auto' }}>
      <button
        type="button"
        className="icon-btn game-back-btn"
        onClick={onBack}
        aria-label="Voltar aos 4 jogos"
      >
        <ArrowLeft size={18} />
        <span className="game-back-label">Jogos</span>
      </button>

      <div className="parlor-badge game-top-title">{GAME_META[game].title}</div>

      <div className="game-top-actions">
        {showUndo && onUndo && (
          <button
            type="button"
            className="icon-btn icon-btn-square"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Desfazer última jogada"
            title="Desfazer"
          >
            <Undo2 size={17} />
          </button>
        )}
        <button
          type="button"
          className="icon-btn icon-btn-square"
          onClick={onOpenSettings}
          aria-label="Alterar regras da partida"
          title="Regras da partida"
        >
          <Settings size={17} />
        </button>
        <button
          type="button"
          className="icon-btn icon-btn-square"
          onClick={onOpenRules}
          aria-label="Como jogar"
          title="Como jogar"
        >
          <BookOpen size={17} />
        </button>
        <button
          type="button"
          className="icon-btn icon-btn-square"
          onClick={onToggleSound}
          aria-label={soundOn ? 'Desativar som' : 'Ativar som'}
          title={soundOn ? 'Som ligado' : 'Mudo'}
        >
          {soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
        </button>
        <button
          type="button"
          className="icon-btn icon-btn-square"
          onClick={onRestart}
          aria-label="Reiniciar partida"
          title="Reiniciar"
        >
          <RotateCcw size={17} />
        </button>
      </div>
    </header>
  );
}
