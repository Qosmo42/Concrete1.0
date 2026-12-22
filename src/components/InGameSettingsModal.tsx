import { Settings, X } from 'lucide-react';
import type { AllRules, GameId } from '../types';
import { GAME_META } from '../constants/colors';
import { GameRulesControls } from './GameRulesControls';

interface InGameSettingsModalProps {
  game: GameId;
  rules: AllRules;
  onChangeRules: (nextRules: AllRules) => void;
  onClose: () => void;
}

export function InGameSettingsModal({
  game,
  rules,
  onChangeRules,
  onClose,
}: InGameSettingsModalProps) {
  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Regras da partida de ${GAME_META[game].title}`}
    >
      <div className="parchment-panel modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Settings size={21} color="var(--parlor-green-dark)" />
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.38rem' }}>
              Regras de {GAME_META[game].title}
            </h2>
          </div>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '8px', borderRadius: 10 }}
            onClick={onClose}
            aria-label="Fechar configurações"
          >
            <X size={20} />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-muted)', lineHeight: 1.45 }}>
          As mudanças valem imediatamente nesta partida, sem perder as jogadas feitas.
        </p>

        <div
          style={{
            background: '#F4ECDC',
            border: '1.5px solid #DAC8AA',
            borderRadius: 14,
            padding: '8px 14px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 11,
          }}
        >
          <GameRulesControls game={game} rules={rules} mode="ingame" onChange={onChangeRules} />
        </div>

        <button type="button" className="btn-primary" onClick={onClose}>
          Voltar para a partida
        </button>
      </div>
    </div>
  );
}
