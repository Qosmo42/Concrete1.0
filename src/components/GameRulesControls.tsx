import type { AllRules, GameId } from '../types';
import { playWoodTap } from '../utils/sound';

interface GameRulesControlsProps {
  game: GameId;
  rules: AllRules;
  mode: 'setup' | 'ingame';
  onChange: (nextRules: AllRules) => void;
}

function RuleSwitch({
  label,
  hint,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="rule-row" style={{ opacity: disabled ? 0.58 : 1 }}>
      <div className="rule-text">
        <span className="rule-name">{label}</span>
        <span className="rule-hint">{hint}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className={`switch-btn ${checked ? 'on' : ''}`}
        style={{ cursor: disabled ? 'not-allowed' : 'pointer' }}
        onClick={() => {
          if (disabled) return;
          playWoodTap(checked ? 0.9 : 1.15);
          onChange(!checked);
        }}
      >
        <span className="switch-knob" />
      </button>
    </div>
  );
}

export function GameRulesControls({ game, rules, mode, onChange }: GameRulesControlsProps) {
  if (game === 'chess') {
    return (
      <>
        {mode === 'setup' && (
          <div style={{ paddingTop: 6 }}>
            <span className="rule-name" style={{ display: 'block', marginBottom: 8 }}>
              Relógio por jogador
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              {([0, 5, 10, 15] as const).map((mins) => (
                <button
                  key={mins}
                  type="button"
                  className={`segmented-btn ${rules.chess.timeControlMinutes === mins ? 'active' : ''}`}
                  style={{ padding: '8px 4px', fontSize: '0.82rem' }}
                  onClick={() => {
                    playWoodTap(1.05);
                    onChange({
                      ...rules,
                      chess: { ...rules.chess, timeControlMinutes: mins },
                    });
                  }}
                >
                  {mins === 0 ? 'Livre' : `${mins} min`}
                </button>
              ))}
            </div>
          </div>
        )}
        <RuleSwitch
          label="Girar tabuleiro a cada jogada"
          hint="Útil para passar o celular entre os jogadores"
          checked={rules.chess.flipBoardEachTurn}
          onChange={(v) =>
            onChange({ ...rules, chess: { ...rules.chess, flipBoardEachTurn: v } })
          }
        />
        <RuleSwitch
          label="Destacar lances válidos"
          hint="Mostra as casas possíveis ao selecionar uma peça"
          checked={rules.chess.showLegalMoves}
          onChange={(v) =>
            onChange({ ...rules, chess: { ...rules.chess, showLegalMoves: v } })
          }
        />
        <RuleSwitch
          label="Permitir desfazer lance"
          hint="Habilita o botão de voltar a última jogada"
          checked={rules.chess.allowUndo}
          onChange={(v) =>
            onChange({ ...rules, chess: { ...rules.chess, allowUndo: v } })
          }
        />
      </>
    );
  }

  if (game === 'checkers') {
    return (
      <>
        <RuleSwitch
          label="Captura obrigatória"
          hint="Padrão das Damas Brasileiras: quando puder capturar, é obrigatório"
          checked={rules.checkers.mandatoryCapture}
          onChange={(v) =>
            onChange({
              ...rules,
              checkers: { ...rules.checkers, mandatoryCapture: v },
            })
          }
        />
        <RuleSwitch
          label="Lei da maioria"
          hint={
            rules.checkers.mandatoryCapture
              ? 'Obriga escolher a sequência que captura o maior número de peças'
              : 'Ative "Captura obrigatória" para aplicar a lei da maioria'
          }
          checked={rules.checkers.majorityRule}
          disabled={!rules.checkers.mandatoryCapture}
          onChange={(v) =>
            onChange({ ...rules, checkers: { ...rules.checkers, majorityRule: v } })
          }
        />
        <RuleSwitch
          label="Dama voadora"
          hint="A Dama desliza e captura a qualquer distância na diagonal"
          checked={rules.checkers.flyingKing}
          onChange={(v) =>
            onChange({ ...rules, checkers: { ...rules.checkers, flyingKing: v } })
          }
        />
        <RuleSwitch
          label="Pedra captura para trás"
          hint="Permite capturar na diagonal de trás (regra brasileira)"
          checked={rules.checkers.backwardCapture}
          onChange={(v) =>
            onChange({
              ...rules,
              checkers: { ...rules.checkers, backwardCapture: v },
            })
          }
        />
        <RuleSwitch
          label="Girar tabuleiro a cada jogada"
          hint="Vira o tabuleiro automaticamente ao trocar de jogador"
          checked={rules.checkers.flipBoardEachTurn}
          onChange={(v) =>
            onChange({
              ...rules,
              checkers: { ...rules.checkers, flipBoardEachTurn: v },
            })
          }
        />
        <RuleSwitch
          label="Permitir desfazer lance"
          hint="Habilita o botão de voltar a última jogada"
          checked={rules.checkers.allowUndo}
          onChange={(v) =>
            onChange({
              ...rules,
              checkers: { ...rules.checkers, allowUndo: v },
            })
          }
        />
      </>
    );
  }

  if (game === 'ludo') {
    return (
      <>
        <RuleSwitch
          label="Sair da base com 1 ou 6"
          hint="Desligado: sai apenas ao tirar 6 (tradicional)"
          checked={rules.ludo.exitOnOneOrSix}
          onChange={(v) =>
            onChange({ ...rules, ludo: { ...rules.ludo, exitOnOneOrSix: v } })
          }
        />
        <RuleSwitch
          label="Jogar de novo ao tirar 6"
          hint="Concede uma nova rolagem sempre que sair 6"
          checked={rules.ludo.extraTurnOnSix}
          onChange={(v) =>
            onChange({ ...rules, ludo: { ...rules.ludo, extraTurnOnSix: v } })
          }
        />
        <RuleSwitch
          label="Três 6 seguidos perde a vez"
          hint="Evita sequências infinitas de 6 no mesmo turno"
          checked={rules.ludo.threeSixesPenalty}
          onChange={(v) =>
            onChange({ ...rules, ludo: { ...rules.ludo, threeSixesPenalty: v } })
          }
        />
        <RuleSwitch
          label="Bônus ao capturar ou chegar no centro"
          hint="Ganha uma rolagem extra ao derrubar um adversário ou concluir um peão"
          checked={rules.ludo.bonusOnCaptureOrHome}
          onChange={(v) =>
            onChange({
              ...rules,
              ludo: { ...rules.ludo, bonusOnCaptureOrHome: v },
            })
          }
        />
        <RuleSwitch
          label="Casas seguras com estrela"
          hint="Saídas coloridas e estrelas protegem peões contra captura"
          checked={rules.ludo.safeStars}
          onChange={(v) =>
            onChange({ ...rules, ludo: { ...rules.ludo, safeStars: v } })
          }
        />
        <RuleSwitch
          label="Chegada exata no centro"
          hint="É necessário tirar o número exato para entrar no triângulo final"
          checked={rules.ludo.exactFinish}
          onChange={(v) =>
            onChange({ ...rules, ludo: { ...rules.ludo, exactFinish: v } })
          }
        />
      </>
    );
  }

  // Trilha
  return (
    <>
      <RuleSwitch
        label="Permitir voo com 3 peças"
        hint="Ao restarem 3 peças, você pode saltar para qualquer ponto livre"
        checked={rules.trilha.allowFlying}
        onChange={(v) =>
          onChange({ ...rules, trilha: { ...rules.trilha, allowFlying: v } })
        }
      />
      <RuleSwitch
        label="Variante 12 peças com diagonais"
        hint={
          mode === 'ingame'
            ? 'Disponível apenas ao configurar uma nova partida'
            : 'Adiciona linhas diagonais nos 4 cantos e 12 peças por jogador'
        }
        checked={rules.trilha.twelveMenVariant}
        disabled={mode === 'ingame'}
        onChange={(v) =>
          onChange({
            ...rules,
            trilha: { ...rules.trilha, twelveMenVariant: v },
          })
        }
      />
      <RuleSwitch
        label="Permitir desfazer lance"
        hint="Habilita o botão de voltar a última jogada"
        checked={rules.trilha.allowUndo}
        onChange={(v) =>
          onChange({ ...rules, trilha: { ...rules.trilha, allowUndo: v } })
        }
      />
    </>
  );
}
