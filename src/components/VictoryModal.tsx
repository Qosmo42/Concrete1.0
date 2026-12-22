import { RotateCcw, Settings2, Trophy, Home } from 'lucide-react';
import { PIECE_COLORS } from '../constants/colors';
import type { PieceColorId } from '../types';

interface VictoryModalProps {
  title: string;
  subtitle: string;
  winnerColor?: PieceColorId;
  rankings?: Array<{ name: string; color: PieceColorId; place: number }>;
  onRematch: () => void;
  onChangeSetup: () => void;
  onGoHome: () => void;
}

export function VictoryModal({
  title,
  subtitle,
  winnerColor,
  rankings,
  onRematch,
  onChangeSetup,
  onGoHome,
}: VictoryModalProps) {
  const colorSpec = winnerColor ? PIECE_COLORS[winnerColor] : null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Fim de partida">
      <div className="parchment-panel modal-card" style={{ textAlign: 'center', alignItems: 'center' }}>
        <div
          style={{
            width: 68,
            height: 68,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: colorSpec
              ? `radial-gradient(circle at 32% 30%, ${colorSpec.light}, ${colorSpec.main} 68%, ${colorSpec.dark})`
              : 'linear-gradient(135deg, #FCE068, #C59712)',
            border: '3px solid var(--parlor-gold)',
            boxShadow: '0 8px 20px rgba(0,0,0,0.28)',
            color: colorSpec ? colorSpec.text : '#1F1812',
          }}
        >
          <Trophy size={32} />
        </div>

        <div>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.6rem', color: 'var(--ink-espresso)' }}>
            {title}
          </h2>
          <p style={{ margin: '6px 0 0', fontSize: '0.94rem', color: 'var(--ink-muted)', lineHeight: 1.45 }}>
            {subtitle}
          </p>
        </div>

        {rankings && rankings.length > 0 && (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rankings.map((entry) => {
              const spec = PIECE_COLORS[entry.color];
              return (
                <div
                  key={`${entry.place}-${entry.name}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 12px',
                    borderRadius: 11,
                    background: entry.place === 1 ? '#FBF1CE' : '#EFE7D6',
                    border: entry.place === 1 ? '1.5px solid var(--parlor-gold)' : '1px solid #D8C7A8',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontWeight: 800, minWidth: 24 }}>{entry.place}º</span>
                    <span
                      className="player-dot"
                      style={{
                        width: 18,
                        height: 18,
                        background: spec.main,
                        border: `1.5px solid ${spec.stroke}`,
                      }}
                    />
                    <span style={{ fontWeight: 700 }}>{entry.name}</span>
                  </div>
                  <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>{spec.name}</span>
                </div>
              );
            })}
          </div>
        )}

        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 9, marginTop: 4 }}>
          <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={onRematch}>
            <RotateCcw size={18} />
            Jogar novamente
          </button>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button type="button" className="btn-secondary" onClick={onChangeSetup}>
              <Settings2 size={17} />
              Configurar
            </button>
            <button type="button" className="btn-secondary" onClick={onGoHome}>
              <Home size={17} />
              4 Jogos
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
