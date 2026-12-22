import { useState } from 'react';
import { X } from 'lucide-react';
import type { GameId } from '../types';
import { GAME_META } from '../constants/colors';
import { HOW_TO_PLAY } from '../constants/rules';

interface RulesModalProps {
  initialGame: GameId;
  allowTabs?: boolean;
  onClose: () => void;
}

const GAMES: GameId[] = ['chess', 'checkers', 'ludo', 'trilha'];

export function RulesModal({ initialGame, allowTabs = true, onClose }: RulesModalProps) {
  const [active, setActive] = useState<GameId>(initialGame);
  const guide = HOW_TO_PLAY[active];

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Como jogar">
      <div className="parchment-panel modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.45rem' }}>
            Como jogar {GAME_META[active].title}
          </h2>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '8px', borderRadius: 10 }}
            onClick={onClose}
            aria-label="Fechar regras"
          >
            <X size={20} />
          </button>
        </div>

        {allowTabs && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {GAMES.map((g) => (
              <button
                key={g}
                type="button"
                className={`segmented-btn ${active === g ? 'active' : ''}`}
                style={{ padding: '8px 6px', fontSize: '0.84rem' }}
                onClick={() => setActive(g)}
              >
                {GAME_META[g].title}
              </button>
            ))}
          </div>
        )}

        <p style={{ margin: 0, fontSize: '0.94rem', lineHeight: 1.55, color: 'var(--ink-espresso)' }}>
          {guide.intro}
        </p>

        {guide.sections.map((section) => (
          <div
            key={section.heading}
            style={{
              background: '#EFE7D6',
              borderRadius: 12,
              padding: '12px 14px',
              border: '1px solid #D8C6A7',
            }}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: '0.94rem', fontWeight: 700, color: 'var(--parlor-green-dark)' }}>
              {section.heading}
            </h3>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.88rem', lineHeight: 1.5 }}>
              {section.items.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
        ))}

        <button type="button" className="btn-primary" onClick={onClose}>
          Entendi, vamos jogar
        </button>
      </div>
    </div>
  );
}
