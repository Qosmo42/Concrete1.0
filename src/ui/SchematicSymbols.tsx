/**
 * CircuitLoft — Textbook 2D IEEE Schematic Symbols (Phase 1 + Phase 2, Strict LTR SVGs)
 *
 * Every SVG enforces direction="ltr" and .eng-ltr isolation so Persian RTL mode never
 * reverses pin names (C/B/E, G/D/S, A/K, PRI/SEC, 1..8, CH1-4) or engineering values.
 */

import React from 'react';
import type { SchematicSymbolId } from '../core/catalog';
import type { LedColorId } from '../core/contracts';

const LED_HEX: Record<LedColorId, string> = {
  red: '#ef4444',
  green: '#22c55e',
  blue: '#3b82f6',
  yellow: '#facc15',
  white: '#f8fafc',
};

/** Extract a compact, collision-free MPN/part label for 2D IEEE SVG previews (e.g. "Texas Instruments LM741CN/NOPB" -> "LM741CN"). */
function formatConciseSymbolLabel(raw: string | undefined, fallback: string, maxLen = 11): string {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  let candidate = trimmed;
  // Strip verbose manufacturer prefix when followed by an alphanumeric MPN token
  if (candidate.includes(' ')) {
    const tokens = candidate.split(/\s+/).filter(Boolean);
    const mpnToken = [...tokens]
      .reverse()
      .find((tok) => /\d/.test(tok) && /[A-Za-z]/.test(tok) && tok.length >= 3);
    if (mpnToken) {
      candidate = mpnToken;
    } else {
      candidate = tokens[tokens.length - 1] ?? candidate;
    }
  }
  // Drop package/RoHS suffixes like /NOPB, -ND, ,112 when still too wide
  if (candidate.length > maxLen) {
    const base = candidate.split(/[/,]/)[0]?.trim();
    if (base && base.length >= 3) {
      candidate = base;
    }
  }
  if (candidate.length > maxLen) {
    candidate = `${candidate.slice(0, maxLen - 1)}…`;
  }
  return candidate;
}

export interface SchematicSymbolProps {
  symbolId: SchematicSymbolId;
  valueLabel?: string;
  partLabel?: string;
  ledColor?: LedColorId;
  compact?: boolean;
  className?: string;
}

export const SchematicSymbol: React.FC<SchematicSymbolProps> = ({
  symbolId,
  valueLabel,
  partLabel,
  ledColor,
  compact = false,
  className = '',
}) => {
  const stroke = 'var(--schematic-stroke, #e2ecf8)';
  const accent = 'var(--schematic-accent, #38bdf8)';
  const pinColor = 'var(--schematic-pin, #34d399)';
  const muted = 'var(--schematic-muted, #7c93ad)';

  const renderInner = () => {
    switch (symbolId) {
      case 'resistor':
        return (
          <g>
            <line x1="20" y1="68" x2="64" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="176" y1="68" x2="220" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <polyline
              points="64,68 73,52 91,84 109,52 127,84 145,52 163,84 176,68"
              fill="none"
              stroke={stroke}
              strokeWidth="2.8"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <circle cx="20" cy="68" r="3.6" fill={pinColor} />
            <circle cx="220" cy="68" r="3.6" fill={pinColor} />
            {!compact && (
              <>
                <text x="20" y="56" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">1</text>
                <text x="220" y="56" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">2</text>
                <text x="120" y="34" textAnchor="middle" fill={accent} fontSize="13" fontWeight="700" direction="ltr">
                  {valueLabel || 'R'}
                </text>
                <text x="120" y="112" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  IEEE RESISTOR • 1/4W
                </text>
              </>
            )}
          </g>
        );

      case 'capacitor':
        return (
          <g>
            <line x1="24" y1="68" x2="106" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="134" y1="68" x2="216" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="106" y1="38" x2="106" y2="98" stroke={stroke} strokeWidth="3.4" strokeLinecap="round" />
            <line x1="134" y1="38" x2="134" y2="98" stroke={stroke} strokeWidth="3.4" strokeLinecap="round" />
            <circle cx="24" cy="68" r="3.6" fill={pinColor} />
            <circle cx="216" cy="68" r="3.6" fill={pinColor} />
            {!compact && (
              <>
                <text x="24" y="55" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">1</text>
                <text x="216" y="55" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">2</text>
                <text x="120" y="25" textAnchor="middle" fill={accent} fontSize="13" fontWeight="700" direction="ltr">
                  {valueLabel || 'C'}
                </text>
                <text x="120" y="120" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  NON-POLARIZED CAPACITOR
                </text>
              </>
            )}
          </g>
        );

      case 'capacitor-polarized':
        return (
          <g>
            <line x1="24" y1="68" x2="105" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="133" y1="68" x2="216" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="105" y1="38" x2="105" y2="98" stroke={stroke} strokeWidth="3.4" strokeLinecap="round" />
            <path d="M 139 39 Q 124 68 139 97" fill="none" stroke={stroke} strokeWidth="3.4" strokeLinecap="round" />
            <g stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round">
              <line x1="82" y1="45" x2="94" y2="45" />
              <line x1="88" y1="39" x2="88" y2="51" />
            </g>
            <line x1="147" y1="45" x2="157" y2="45" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="24" cy="68" r="3.6" fill="#ef4444" />
            <circle cx="216" cy="68" r="3.6" fill={accent} />
            {!compact && (
              <>
                <text x="24" y="55" textAnchor="middle" fill="#ef4444" fontSize="12" fontWeight="700" direction="ltr">+</text>
                <text x="216" y="55" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700" direction="ltr">-</text>
                <text x="120" y="25" textAnchor="middle" fill={accent} fontSize="13" fontWeight="700" direction="ltr">
                  {valueLabel || 'C_POL'}
                </text>
                <text x="120" y="120" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  POLARIZED ELECTROLYTIC (+/-)
                </text>
              </>
            )}
          </g>
        );

      case 'inductor':
        return (
          <g>
            <line x1="20" y1="74" x2="54" y2="74" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="186" y1="74" x2="220" y2="74" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <path
              d="M 54 74 A 16.5 16.5 0 0 1 87 74 A 16.5 16.5 0 0 1 120 74 A 16.5 16.5 0 0 1 153 74 A 16.5 16.5 0 0 1 186 74"
              fill="none"
              stroke={stroke}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <line x1="56" y1="49" x2="184" y2="49" stroke={muted} strokeWidth="2" strokeDasharray="5 3" />
            <circle cx="20" cy="74" r="3.6" fill={pinColor} />
            <circle cx="220" cy="74" r="3.6" fill={pinColor} />
            {!compact && (
              <>
                <text x="20" y="61" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">1</text>
                <text x="220" y="61" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">2</text>
                <text x="120" y="30" textAnchor="middle" fill={accent} fontSize="13" fontWeight="700" direction="ltr">
                  {valueLabel || 'L'}
                </text>
                <text x="120" y="114" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  IEEE INDUCTOR • COIL
                </text>
              </>
            )}
          </g>
        );

      case 'led': {
        const glowColor = LED_HEX[ledColor ?? 'red'];
        return (
          <g>
            <line x1="24" y1="74" x2="92" y2="74" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="146" y1="74" x2="216" y2="74" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            {/* Diode Triangle */}
            <polygon points="92,52 92,96 142,74" fill={glowColor} fillOpacity="0.22" stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" />
            {/* Cathode Bar */}
            <line x1="144" y1="50" x2="144" y2="98" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
            {/* Two diagonal emitted photon arrows */}
            <g stroke={glowColor} strokeWidth="2.2" strokeLinecap="round">
              <line x1="128" y1="46" x2="146" y2="28" />
              <polygon points="150,24 140,26 147,33" fill={glowColor} stroke="none" />
              <line x1="145" y1="52" x2="163" y2="34" />
              <polygon points="167,30 157,32 164,39" fill={glowColor} stroke="none" />
            </g>
            <circle cx="24" cy="74" r="3.6" fill="#ef4444" />
            <circle cx="216" cy="74" r="3.6" fill={accent} />
            {!compact && (
              <>
                <circle cx="72" cy="30" r="5" fill={glowColor} />
                <text x="24" y="60" textAnchor="middle" fill="#ef4444" fontSize="11.5" fontWeight="700" direction="ltr">A (+)</text>
                <text x="216" y="60" textAnchor="middle" fill={accent} fontSize="11.5" fontWeight="700" direction="ltr">K (-)</text>
                <text x="120" y="122" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  {formatConciseSymbolLabel(partLabel, 'LED 5MM', 14)} • {valueLabel || '2.0V'}
                </text>
              </>
            )}
          </g>
        );
      }

      case 'diode':
      case 'diode-zener':
      case 'diode-schottky': {
        const isZener = symbolId === 'diode-zener';
        const isSchottky = symbolId === 'diode-schottky';
        return (
          <g>
            <line x1="24" y1="68" x2="92" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="144" y1="68" x2="216" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <polygon points="92,46 92,90 142,68" fill="none" stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" />
            {isZener ? (
              <polyline points="134,42 144,47 144,89 154,94" fill="none" stroke={accent} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            ) : isSchottky ? (
              <polyline points="134,53 134,45 144,45 144,91 154,91 154,83" fill="none" stroke={accent} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <line x1="144" y1="44" x2="144" y2="92" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
            )}
            <circle cx="24" cy="68" r="3.6" fill="#ef4444" />
            <circle cx="216" cy="68" r="3.6" fill={accent} />
            {!compact && (
              <>
                <text x="24" y="54" textAnchor="middle" fill="#ef4444" fontSize="11" fontWeight="700" direction="ltr">A (+)</text>
                <text x="216" y="54" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700" direction="ltr">K (-)</text>
                <text x="120" y="25" textAnchor="middle" fill={accent} fontSize="12.5" fontWeight="700" direction="ltr">
                  {formatConciseSymbolLabel(partLabel, 'DIODE', 14)}
                </text>
                <text x="120" y="118" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  {isZener ? 'IEEE ZENER DIODE' : isSchottky ? 'IEEE SCHOTTKY DIODE' : 'IEEE SILICON DIODE'}
                </text>
              </>
            )}
          </g>
        );
      }

      case 'bjt-npn':
      case 'bjt-pnp': {
        const isPnp = symbolId === 'bjt-pnp';
        return (
          <g>
            <circle cx="122" cy="68" r="38" fill="none" stroke={muted} strokeWidth="1.8" strokeDasharray="3 2" />
            <line x1="42" y1="68" x2="106" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="106" y1="45" x2="106" y2="91" stroke={stroke} strokeWidth="4" strokeLinecap="round" />
            <polyline points="106,57 146,35 146,16" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="106,79 146,101 146,120" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            {isPnp ? (
              <polygon points="113,83 125,83 120,94" fill={accent} />
            ) : (
              <polygon points="140,98 128,98 133,87" fill={accent} />
            )}
            <circle cx="42" cy="68" r="3.6" fill={pinColor} />
            <circle cx="146" cy="16" r="3.6" fill={pinColor} />
            <circle cx="146" cy="120" r="3.6" fill={pinColor} />
            {!compact && (
              <>
                <text x="34" y="57" textAnchor="end" fill={pinColor} fontSize="12" fontWeight="700" direction="ltr">B</text>
                <text x="160" y="21" textAnchor="start" fill={pinColor} fontSize="12" fontWeight="700" direction="ltr">C</text>
                <text x="160" y="123" textAnchor="start" fill={pinColor} fontSize="12" fontWeight="700" direction="ltr">E</text>
                <text x="195" y="64" textAnchor="middle" fill={accent} fontSize="11.5" fontWeight="700" direction="ltr">
                  {formatConciseSymbolLabel(partLabel, isPnp ? 'PNP' : 'NPN', 10)}
                </text>
                <text x="195" y="80" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  {isPnp ? 'BJT PNP' : 'BJT NPN'}
                </text>
              </>
            )}
          </g>
        );
      }

      case 'mosfet-nch':
      case 'mosfet-pch': {
        const isPch = symbolId === 'mosfet-pch';
        return (
          <g>
            <circle cx="122" cy="68" r="40" fill="none" stroke={muted} strokeWidth="1.8" strokeDasharray="3 2" />
            <polyline points="38,94 94,94 94,42" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="106" y1="40" x2="106" y2="54" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
            <line x1="106" y1="61" x2="106" y2="75" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
            <line x1="106" y1="82" x2="106" y2="96" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
            <polyline points="106,47 146,47 146,16" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="106,89 146,89 146,120" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="106,68 146,68 146,89" fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            {/* N-Ch points IN, P-Ch points OUT */}
            {isPch ? (
              <polygon points="134,68 121,62 121,74" fill={accent} />
            ) : (
              <polygon points="108,68 121,62 121,74" fill={accent} />
            )}
            <circle cx="38" cy="94" r="3.6" fill={pinColor} />
            <circle cx="146" cy="16" r="3.6" fill={pinColor} />
            <circle cx="146" cy="120" r="3.6" fill={pinColor} />
            {!compact && (
              <>
                <text x="30" y="88" textAnchor="end" fill={pinColor} fontSize="12" fontWeight="700" direction="ltr">G</text>
                <text x="159" y="21" textAnchor="start" fill={pinColor} fontSize="12" fontWeight="700" direction="ltr">D</text>
                <text x="159" y="123" textAnchor="start" fill={pinColor} fontSize="12" fontWeight="700" direction="ltr">S</text>
                <text x="200" y="64" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700" direction="ltr">
                  {formatConciseSymbolLabel(partLabel, isPch ? 'PMOS' : 'NMOS', 10)}
                </text>
                <text x="200" y="80" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                  {isPch ? 'P-CH ENH' : 'N-CH ENH'}
                </text>
              </>
            )}
          </g>
        );
      }

      case 'transformer-ct':
      case 'transformer-iso':
      case 'transformer-4pin': {
        const isCt = symbolId === 'transformer-ct';
        return (
          <g>
            {/* Primary leads & 4 vertical loops */}
            <line x1="26" y1="30" x2="86" y2="30" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="26" y1="102" x2="86" y2="102" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
            <path
              d="M 86 30 A 9 9 0 0 1 86 48 A 9 9 0 0 1 86 66 A 9 9 0 0 1 86 84 A 9 9 0 0 1 86 102"
              fill="none"
              stroke={stroke}
              strokeWidth="2.6"
            />
            {/* Dual laminated iron core lines */}
            <line x1="115" y1="24" x2="115" y2="108" stroke={accent} strokeWidth="2.6" />
            <line x1="125" y1="24" x2="125" y2="108" stroke={accent} strokeWidth="2.6" />
            {/* Secondary loops & leads */}
            <path
              d="M 154 30 A 9 9 0 0 0 154 48 A 9 9 0 0 0 154 66 A 9 9 0 0 0 154 84 A 9 9 0 0 0 154 102"
              fill="none"
              stroke={stroke}
              strokeWidth="2.6"
            />
            <line x1="154" y1="30" x2="214" y2="30" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="154" y1="102" x2="214" y2="102" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
            {isCt && <line x1="154" y1="66" x2="214" y2="66" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />}
            {/* Phase polarity dots */}
            <circle cx="76" cy="36" r="2.8" fill={accent} />
            <circle cx="164" cy="36" r="2.8" fill={accent} />
            {/* Terminals */}
            <circle cx="26" cy="30" r="3.4" fill={pinColor} />
            <circle cx="26" cy="102" r="3.4" fill={pinColor} />
            <circle cx="214" cy="30" r="3.4" fill={pinColor} />
            <circle cx="214" cy="102" r="3.4" fill={pinColor} />
            {isCt && <circle cx="214" cy="66" r="3.4" fill={accent} />}
            {!compact && (
              <>
                <text x="26" y="21" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">PRI1</text>
                <text x="26" y="117" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">PRI2</text>
                <text x="214" y="21" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">SEC1</text>
                {isCt && <text x="214" y="58" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">CT</text>}
                <text x="214" y="117" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">SEC2</text>
                <text x="120" y="128" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                  {valueLabel || (isCt ? 'STEP-DOWN CT' : 'ISOLATION XFMR')}
                </text>
              </>
            )}
          </g>
        );
      }

      case 'opamp':
        return (
          <g>
            {/* Triangle */}
            <polygon points="74,26 74,110 174,68" fill="rgba(56,189,248,0.08)" stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" />
            {/* Inputs & Output */}
            <line x1="24" y1="50" x2="74" y2="50" stroke={stroke} strokeWidth="2.4" />
            <line x1="24" y1="86" x2="74" y2="86" stroke={stroke} strokeWidth="2.4" />
            <line x1="174" y1="68" x2="220" y2="68" stroke={stroke} strokeWidth="2.4" />
            {/* Supply rails */}
            <line x1="114" y1="16" x2="114" y2="43" stroke="#ef4444" strokeWidth="2" />
            <line x1="114" y1="93" x2="114" y2="120" stroke={accent} strokeWidth="2" />
            {/* + and - inside triangle */}
            <text x="86" y="55" textAnchor="middle" fill="#ef4444" fontSize="14" fontWeight="800" direction="ltr">+</text>
            <text x="86" y="91" textAnchor="middle" fill={accent} fontSize="16" fontWeight="800" direction="ltr">−</text>
            <circle cx="24" cy="50" r="3.4" fill={pinColor} />
            <circle cx="24" cy="86" r="3.4" fill={pinColor} />
            <circle cx="220" cy="68" r="3.4" fill={pinColor} />
            {!compact && (
              <>
                <text x="22" y="42" textAnchor="start" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">3:IN+</text>
                <text x="22" y="102" textAnchor="start" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">2:IN-</text>
                <text x="218" y="58" textAnchor="end" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">6:OUT</text>
                <text x="120" y="21" textAnchor="start" fill="#ef4444" fontSize="9.5" fontWeight="700" direction="ltr">7:V+</text>
                <text x="120" y="123" textAnchor="start" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">4:V-</text>
                <text x="222" y="22" textAnchor="end" fill={accent} fontSize="10.5" fontWeight="700" direction="ltr">
                  {formatConciseSymbolLabel(partLabel, 'OPAMP', 11)}
                </text>
              </>
            )}
          </g>
        );

      case 'timer-555':
        return (
          <g>
            <rect x="66" y="18" width="108" height="100" rx="6" fill="rgba(56,189,248,0.08)" stroke={stroke} strokeWidth="2.4" />
            {/* Left 4 pins */}
            {[34, 56, 78, 100].map((y, idx) => (
              <g key={`l-${idx}`}>
                <line x1="28" y1={y} x2="66" y2={y} stroke={stroke} strokeWidth="2.2" />
                <circle cx="28" cy={y} r="3" fill={pinColor} />
              </g>
            ))}
            {/* Right 4 pins */}
            {[34, 56, 78, 100].map((y, idx) => (
              <g key={`r-${idx}`}>
                <line x1="174" y1={y} x2="212" y2={y} stroke={stroke} strokeWidth="2.2" />
                <circle cx="212" cy={y} r="3" fill={pinColor} />
              </g>
            ))}
            {!compact && (
              <>
                <text x="120" y="64" textAnchor="middle" fill={accent} fontSize="13" fontWeight="800" direction="ltr">NE555</text>
                <text x="120" y="79" textAnchor="middle" fill={muted} fontSize="8.5" direction="ltr">TIMER IC</text>
                <text x="72" y="37" textAnchor="start" fill={pinColor} fontSize="8.5" fontWeight="700" direction="ltr">4:RST</text>
                <text x="72" y="59" textAnchor="start" fill={pinColor} fontSize="8.5" fontWeight="700" direction="ltr">2:TRG</text>
                <text x="72" y="81" textAnchor="start" fill={pinColor} fontSize="8.5" fontWeight="700" direction="ltr">6:THR</text>
                <text x="72" y="103" textAnchor="start" fill={pinColor} fontSize="8.5" fontWeight="700" direction="ltr">1:GND</text>
                <text x="168" y="37" textAnchor="end" fill="#ef4444" fontSize="8.5" fontWeight="700" direction="ltr">8:VCC</text>
                <text x="168" y="59" textAnchor="end" fill={accent} fontSize="8.5" fontWeight="700" direction="ltr">3:OUT</text>
                <text x="168" y="81" textAnchor="end" fill={pinColor} fontSize="8.5" fontWeight="700" direction="ltr">7:DIS</text>
                <text x="168" y="103" textAnchor="end" fill={pinColor} fontSize="8.5" fontWeight="700" direction="ltr">5:CTL</text>
              </>
            )}
          </g>
        );

      case 'potentiometer':
        return (
          <g>
            <line x1="20" y1="76" x2="64" y2="76" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="176" y1="76" x2="220" y2="76" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <polyline
              points="64,76 73,60 91,92 109,60 127,92 145,60 163,92 176,76"
              fill="none"
              stroke={stroke}
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            {/* Wiper arrow */}
            <line x1="120" y1="22" x2="120" y2="54" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
            <polygon points="120,60 113,47 127,47" fill={accent} />
            <circle cx="20" cy="76" r="3.6" fill={pinColor} />
            <circle cx="120" cy="22" r="3.6" fill={accent} />
            <circle cx="220" cy="76" r="3.6" fill={pinColor} />
            {!compact && (
              <>
                <text x="20" y="63" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">1</text>
                <text x="134" y="26" textAnchor="start" fill={accent} fontSize="11" fontWeight="700" direction="ltr">2 (W)</text>
                <text x="220" y="63" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">3</text>
                <text x="120" y="120" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  POTENTIOMETER • {valueLabel || '10 kΩ'}
                </text>
              </>
            )}
          </g>
        );

      case 'fuse':
        return (
          <g>
            <line x1="20" y1="68" x2="72" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="168" y1="68" x2="220" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            {/* Glass body outline */}
            <rect x="72" y="50" width="96" height="36" rx="6" fill="none" stroke={muted} strokeWidth="1.6" strokeDasharray="4 3" />
            {/* IEEE S-curve filament */}
            <path d="M 72 68 C 88 46, 104 46, 120 68 C 136 90, 152 90, 168 68" fill="none" stroke={accent} strokeWidth="3" strokeLinecap="round" />
            <circle cx="20" cy="68" r="3.6" fill={pinColor} />
            <circle cx="220" cy="68" r="3.6" fill={pinColor} />
            {!compact && (
              <>
                <text x="20" y="54" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">1</text>
                <text x="220" y="54" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">2</text>
                <text x="120" y="32" textAnchor="middle" fill={accent} fontSize="12.5" fontWeight="700" direction="ltr">
                  FUSE {valueLabel || '1 A'}
                </text>
                <text x="120" y="116" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  FAST-BLOW CARTRIDGE FUSE
                </text>
              </>
            )}
          </g>
        );

      case 'switch-tactile':
        return (
          <g>
            <line x1="24" y1="78" x2="86" y2="78" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="154" y1="78" x2="216" y2="78" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="86" cy="78" r="4.5" fill="none" stroke={stroke} strokeWidth="2.4" />
            <circle cx="154" cy="78" r="4.5" fill="none" stroke={stroke} strokeWidth="2.4" />
            {/* Pushbutton contact bar & plunger */}
            <line x1="84" y1="54" x2="156" y2="54" stroke={accent} strokeWidth="3" strokeLinecap="round" />
            <line x1="120" y1="30" x2="120" y2="54" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="106" y1="30" x2="134" y2="30" stroke={accent} strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="24" cy="78" r="3.6" fill={pinColor} />
            <circle cx="216" cy="78" r="3.6" fill={pinColor} />
            {!compact && (
              <>
                <text x="32" y="64" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="700" direction="ltr">1A/1B</text>
                <text x="208" y="64" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="700" direction="ltr">2A/2B</text>
                <text x="120" y="118" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  SPST TACTILE PUSH SWITCH
                </text>
              </>
            )}
          </g>
        );

      case 'psu-dc-3ch':
        return (
          <g>
            <rect x="24" y="20" width="192" height="86" rx="8" fill="none" stroke={stroke} strokeWidth="2.2" />
            <rect x="34" y="30" width="80" height="36" rx="4" fill="rgba(52,211,153,0.1)" stroke={pinColor} strokeWidth="1.5" />
            <rect x="126" y="30" width="80" height="36" rx="4" fill="rgba(56,189,248,0.1)" stroke={accent} strokeWidth="1.5" />
            <text x="74" y="47" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="800" direction="ltr">05.00V</text>
            <text x="74" y="60" textAnchor="middle" fill="#fbbf24" fontSize="9.5" fontWeight="700" direction="ltr">0.000A</text>
            <text x="166" y="47" textAnchor="middle" fill={accent} fontSize="11" fontWeight="800" direction="ltr">12.00V</text>
            <text x="166" y="60" textAnchor="middle" fill="#fbbf24" fontSize="9.5" fontWeight="700" direction="ltr">CV / CC</text>
            {/* Binding posts */}
            <circle cx="52" cy="88" r="5" fill="#dc2626" />
            <circle cx="76" cy="88" r="5" fill="#18181b" stroke="#94a3b8" strokeWidth="1.5" />
            <circle cx="110" cy="88" r="5" fill="#16a34a" />
            <circle cx="160" cy="88" r="5" fill="#dc2626" />
            <circle cx="184" cy="88" r="5" fill="#18181b" stroke="#94a3b8" strokeWidth="1.5" />
            {!compact && (
              <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="10" fontWeight="700" direction="ltr">
                3CH DC PSU • 0–30V / 5A
              </text>
            )}
          </g>
        );

      case 'ac-source':
        return (
          <g>
            <line x1="24" y1="68" x2="78" y2="68" stroke="#ef4444" strokeWidth="2.6" strokeLinecap="round" />
            <line x1="162" y1="68" x2="216" y2="68" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="120" cy="68" r="42" fill="rgba(56,189,248,0.08)" stroke={stroke} strokeWidth="2.6" />
            <path d="M 90 68 Q 105 38 120 68 T 150 68" fill="none" stroke={accent} strokeWidth="3" strokeLinecap="round" />
            <circle cx="24" cy="68" r="3.8" fill="#ef4444" />
            <circle cx="216" cy="68" r="3.8" fill={accent} />
            {!compact && (
              <>
                <text x="26" y="54" textAnchor="middle" fill="#ef4444" fontSize="11" fontWeight="700" direction="ltr">L (HOT)</text>
                <text x="214" y="54" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700" direction="ltr">N (NEU)</text>
                <text x="120" y="128" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  APS-500X • 0–300 Vrms AC
                </text>
              </>
            )}
          </g>
        );

      case 'multimeter':
        return (
          <g>
            <rect x="64" y="14" width="112" height="106" rx="10" fill="rgba(250,204,21,0.08)" stroke={stroke} strokeWidth="2.2" />
            <rect x="76" y="24" width="88" height="28" rx="4" fill="rgba(52,211,153,0.12)" stroke={pinColor} strokeWidth="1.5" />
            <text x="120" y="43" textAnchor="middle" fill={pinColor} fontSize="12" fontWeight="800" direction="ltr">5.000 V</text>
            <circle cx="120" cy="76" r="14" fill="none" stroke={accent} strokeWidth="2.2" />
            <line x1="120" y1="76" x2="128" y2="66" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="94" cy="106" r="4.5" fill="#dc2626" />
            <circle cx="120" cy="106" r="4.5" fill="#18181b" stroke="#94a3b8" strokeWidth="1.5" />
            <circle cx="146" cy="106" r="4.5" fill="#f59e0b" />
            {!compact && (
              <>
                <text x="48" y="110" textAnchor="end" fill="#ef4444" fontSize="9.5" fontWeight="700" direction="ltr">VΩ</text>
                <text x="192" y="110" textAnchor="start" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">COM</text>
              </>
            )}
          </g>
        );

      case 'breadboard-830':
        return (
          <g>
            <rect x="24" y="20" width="192" height="96" rx="7" fill="none" stroke={stroke} strokeWidth="2.2" />
            <line x1="34" y1="31" x2="206" y2="31" stroke="#ef4444" strokeWidth="2" />
            <line x1="34" y1="39" x2="206" y2="39" stroke="#3b82f6" strokeWidth="2" />
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => {
              const x = 42 + i * 15.5;
              return (
                <g key={i}>
                  <line x1={x} y1="48" x2={x} y2="63" stroke={pinColor} strokeWidth="2.4" strokeLinecap="round" />
                  <line x1={x} y1="73" x2={x} y2="88" stroke={pinColor} strokeWidth="2.4" strokeLinecap="round" />
                </g>
              );
            })}
            <line x1="34" y1="68" x2="206" y2="68" stroke={muted} strokeWidth="1.5" strokeDasharray="4 3" />
            <line x1="34" y1="97" x2="206" y2="97" stroke="#ef4444" strokeWidth="2" />
            <line x1="34" y1="105" x2="206" y2="105" stroke="#3b82f6" strokeWidth="2" />
            {!compact && (
              <>
                <text x="15" y="34" textAnchor="middle" fill="#ef4444" fontSize="10" fontWeight="700" direction="ltr">+</text>
                <text x="15" y="43" textAnchor="middle" fill="#3b82f6" fontSize="10" fontWeight="700" direction="ltr">-</text>
                <text x="120" y="130" textAnchor="middle" fill={accent} fontSize="10.5" fontWeight="700" direction="ltr">
                  MB-102 • 63×(A-E | F-J) + 2×RAILS
                </text>
              </>
            )}
          </g>
        );

      case 'breadboard-core-630':
        return (
          <g>
            <rect x="26" y="34" width="188" height="68" rx="6" fill="none" stroke={stroke} strokeWidth="2.2" />
            <rect x="74" y="29" width="18" height="5" rx="1.5" fill={accent} />
            <rect x="148" y="29" width="18" height="5" rx="1.5" fill={accent} />
            <rect x="74" y="102" width="18" height="5" rx="1.5" fill={accent} />
            <rect x="148" y="102" width="18" height="5" rx="1.5" fill={accent} />
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => {
              const x = 44 + i * 15.2;
              return (
                <g key={i}>
                  <line x1={x} y1="45" x2={x} y2="62" stroke={pinColor} strokeWidth="2.5" strokeLinecap="round" />
                  <line x1={x} y1="74" x2={x} y2="91" stroke={pinColor} strokeWidth="2.5" strokeLinecap="round" />
                </g>
              );
            })}
            <line x1="34" y1="68" x2="206" y2="68" stroke={muted} strokeWidth="1.6" strokeDasharray="4 3" />
            {!compact && (
              <text x="120" y="126" textAnchor="middle" fill={accent} fontSize="10.5" fontWeight="700" direction="ltr">
                CORE 630 • MODULAR A-J MATRIX
              </text>
            )}
          </g>
        );

      case 'breadboard-power-rail':
        return (
          <g>
            <rect x="24" y="44" width="192" height="44" rx="6" fill="none" stroke={stroke} strokeWidth="2.2" />
            <line x1="38" y1="57" x2="202" y2="57" stroke="#ef4444" strokeWidth="2.8" strokeLinecap="round" />
            <line x1="38" y1="75" x2="202" y2="75" stroke="#3b82f6" strokeWidth="2.8" strokeLinecap="round" />
            {[46, 72, 98, 142, 168, 194].map((x) => (
              <g key={x}>
                <circle cx={x} cy="57" r="2.8" fill="#ef4444" />
                <circle cx={x} cy="75" r="2.8" fill="#3b82f6" />
              </g>
            ))}
            {!compact && (
              <>
                <text x="14" y="61" textAnchor="middle" fill="#ef4444" fontSize="12" fontWeight="700" direction="ltr">+</text>
                <text x="14" y="79" textAnchor="middle" fill="#3b82f6" fontSize="12" fontWeight="700" direction="ltr">-</text>
                <text x="120" y="114" textAnchor="middle" fill={accent} fontSize="10.5" fontWeight="700" direction="ltr">
                  DETACHABLE POWER BUS (+ / -)
                </text>
              </>
            )}
          </g>
        );

      case 'oscilloscope-4ch':
        return (
          <g>
            <rect x="22" y="18" width="196" height="92" rx="8" fill="none" stroke={stroke} strokeWidth="2.2" />
            <rect x="32" y="27" width="110" height="58" rx="4" fill="rgba(14,165,233,0.08)" stroke={accent} strokeWidth="1.6" />
            <line x1="32" y1="56" x2="142" y2="56" stroke={muted} strokeWidth="0.9" strokeDasharray="2 2" />
            <line x1="87" y1="27" x2="87" y2="85" stroke={muted} strokeWidth="0.9" strokeDasharray="2 2" />
            <polyline
              points="36,68 48,68 48,42 74,42 74,68 100,68 100,42 126,42 126,68 138,68"
              fill="none"
              stroke="#facc15"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <circle cx="166" cy="40" r="7" fill="none" stroke={stroke} strokeWidth="1.8" />
            <circle cx="195" cy="40" r="7" fill="none" stroke={stroke} strokeWidth="1.8" />
            <rect x="155" y="56" width="52" height="12" rx="3" fill="none" stroke={muted} strokeWidth="1.4" />
            <text x="181" y="65" textAnchor="middle" fill={pinColor} fontSize="8" fontWeight="700" direction="ltr">1kHz CAL</text>
            {[
              { label: 'CH1', x: 52, color: '#facc15' },
              { label: 'CH2', x: 96, color: '#22d3ee' },
              { label: 'CH3', x: 140, color: '#e879f9' },
              { label: 'CH4', x: 184, color: '#3b82f6' },
            ].map((ch) => (
              <g key={ch.label}>
                <circle cx={ch.x} cy="97" r="5" fill="none" stroke={ch.color} strokeWidth="2" />
                <circle cx={ch.x} cy="97" r="1.8" fill={ch.color} />
                {!compact && (
                  <text x={ch.x} y="124" textAnchor="middle" fill={ch.color} fontSize="9.5" fontWeight="700" direction="ltr">
                    {ch.label}
                  </text>
                )}
              </g>
            ))}
          </g>
        );

      // ==================== PHASE 5: 12 EMBEDDED & IoT SCHEMATICS ====================
      case 'arduino-uno':
        return (
          <g>
            <rect x="50" y="14" width="140" height="98" rx="5" fill="rgba(14,116,144,0.14)" stroke={accent} strokeWidth="2.2" />
            <text x="120" y="45" textAnchor="middle" fill={stroke} fontSize="11" fontWeight="800" direction="ltr">UNO R3</text>
            <text x="120" y="58" textAnchor="middle" fill={muted} fontSize="7.6" fontWeight="700" direction="ltr">ATmega328P</text>
            <text x="120" y="70" textAnchor="middle" fill={pinColor} fontSize="7.4" fontWeight="700" direction="ltr">5V • 16MHz</text>
            {[
              { y: 26, l: '5V', c: '#ef4444' },
              { y: 44, l: '3V3', c: '#f59e0b' },
              { y: 62, l: 'GND', c: muted },
              { y: 80, l: 'A0..A5', c: pinColor },
              { y: 98, l: 'VIN', c: '#ef4444' },
            ].map((p) => (
              <g key={p.l}>
                <line x1="20" y1={p.y} x2="50" y2={p.y} stroke={stroke} strokeWidth="1.8" />
                <circle cx="20" cy={p.y} r="2.8" fill={p.c} />
                {!compact && <text x="55" y={p.y + 3} fill={p.c} fontSize="7.5" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
            {[
              { y: 26, l: 'D13' },
              { y: 44, l: 'D9~' },
              { y: 62, l: 'D7/D8' },
              { y: 80, l: 'D2..D6' },
              { y: 98, l: 'SDA/SCL' },
            ].map((p) => (
              <g key={p.l}>
                <line x1="190" y1={p.y} x2="220" y2={p.y} stroke={stroke} strokeWidth="1.8" />
                <circle cx="220" cy={p.y} r="2.8" fill={accent} />
                {!compact && <text x="185" y={p.y + 3} textAnchor="end" fill={accent} fontSize="7.5" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
            {!compact && (
              <text x="120" y="126" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                ARDUINO UNO R3 • 20 GPIO / 6 PWM
              </text>
            )}
          </g>
        );

      case 'esp32-devkit':
        return (
          <g>
            <rect x="64" y="16" width="112" height="96" rx="5" fill="rgba(56,189,248,0.1)" stroke={accent} strokeWidth="2.2" />
            <path d="M 104 28 Q 120 18 136 28 M 110 34 Q 120 27 130 34" fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeLinecap="round" />
            <text x="120" y="56" textAnchor="middle" fill={stroke} fontSize="12.5" fontWeight="800" direction="ltr">ESP32</text>
            <text x="120" y="71" textAnchor="middle" fill={muted} fontSize="8.2" fontWeight="700" direction="ltr">Wi-Fi + BLE 3.3V</text>
            <text x="120" y="85" textAnchor="middle" fill={pinColor} fontSize="8" fontWeight="700" direction="ltr">30-PIN (B &amp; I)</text>
            {[
              { y: 30, l: '3V3', c: '#ef4444' },
              { y: 48, l: 'GND', c: muted },
              { y: 66, l: 'D4/D2', c: pinColor },
              { y: 84, l: 'VIN', c: '#f59e0b' },
            ].map((p) => (
              <g key={p.l}>
                <line x1="26" y1={p.y} x2="64" y2={p.y} stroke={stroke} strokeWidth="1.8" />
                <circle cx="26" cy={p.y} r="2.8" fill={p.c} />
                {!compact && <text x="68" y={p.y + 3} fill={p.c} fontSize="8" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
            {[
              { y: 30, l: 'D22 SCL' },
              { y: 48, l: 'D21 SDA' },
              { y: 66, l: 'D18/D19' },
              { y: 84, l: 'D23/D5' },
            ].map((p) => (
              <g key={p.l}>
                <line x1="176" y1={p.y} x2="214" y2={p.y} stroke={stroke} strokeWidth="1.8" />
                <circle cx="214" cy={p.y} r="2.8" fill={accent} />
                {!compact && <text x="172" y={p.y + 3} textAnchor="end" fill={accent} fontSize="8" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
            {!compact && (
              <text x="120" y="126" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                ESP32 DEVKIT V1 • DUAL-CORE 240 MHz
              </text>
            )}
          </g>
        );

      case 'rfid-rc522':
        return (
          <g>
            <rect x="64" y="18" width="128" height="90" rx="5" fill="rgba(37,99,235,0.12)" stroke={stroke} strokeWidth="2.1" />
            <rect x="126" y="34" width="52" height="58" rx="4" fill="none" stroke={accent} strokeWidth="1.5" strokeDasharray="3 2" />
            <path d="M 142 54 Q 152 44 162 54 M 146 62 Q 152 56 158 62" fill="none" stroke={accent} strokeWidth="1.7" />
            <text x="152" y="78" textAnchor="middle" fill={accent} fontSize="8.5" fontWeight="800" direction="ltr">13.56MHz</text>
            {['SDA', 'SCK', 'MOSI', 'MISO', 'RST', '3V3'].map((pin, idx) => {
              const y = 27 + idx * 14;
              return (
                <g key={pin}>
                  <line x1="28" y1={y} x2="64" y2={y} stroke={stroke} strokeWidth="1.6" />
                  <circle cx="28" cy={y} r="2.5" fill={pin === '3V3' ? '#ef4444' : pinColor} />
                  {!compact && <text x="68" y={y + 3} fill={stroke} fontSize="8" fontWeight="700" direction="ltr">{pin}</text>}
                </g>
              );
            })}
            {!compact && (
              <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                RFID-RC522 • SPI 3.3V READER
              </text>
            )}
          </g>
        );

      case 'dht22':
        return (
          <g>
            <rect x="74" y="18" width="92" height="72" rx="6" fill="none" stroke={stroke} strokeWidth="2.2" />
            <line x1="90" y1="36" x2="150" y2="36" stroke={muted} strokeWidth="1.5" />
            <line x1="90" y1="48" x2="150" y2="48" stroke={muted} strokeWidth="1.5" />
            <text x="120" y="68" textAnchor="middle" fill={accent} fontSize="11.5" fontWeight="800" direction="ltr">DHT22</text>
            <text x="120" y="81" textAnchor="middle" fill={pinColor} fontSize="8.5" fontWeight="700" direction="ltr">°C / %RH</text>
            {[
              { x: 92, l: 'VCC', c: '#ef4444' },
              { x: 120, l: 'DATA', c: pinColor },
              { x: 148, l: 'GND', c: muted },
            ].map((p) => (
              <g key={p.l}>
                <line x1={p.x} y1="90" x2={p.x} y2="114" stroke={stroke} strokeWidth="2" />
                <circle cx={p.x} cy="114" r="3" fill={p.c} />
                {!compact && <text x={p.x} y="128" textAnchor="middle" fill={p.c} fontSize="9" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
          </g>
        );

      case 'soil-moisture':
        return (
          <g>
            <rect x="60" y="18" width="120" height="66" rx="5" fill="none" stroke={stroke} strokeWidth="2.1" />
            <text x="120" y="45" textAnchor="middle" fill={accent} fontSize="11" fontWeight="800" direction="ltr">SOIL LM393</text>
            <text x="120" y="60" textAnchor="middle" fill={muted} fontSize="8.5" fontWeight="700" direction="ltr">MOISTURE PROBE</text>
            <path d="M 108 68 L 108 80 M 132 68 L 132 80" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" />
            {[
              { x: 76, l: 'VCC', c: '#ef4444' },
              { x: 105, l: 'GND', c: muted },
              { x: 135, l: 'DO', c: pinColor },
              { x: 164, l: 'AO', c: accent },
            ].map((p) => (
              <g key={p.l}>
                <line x1={p.x} y1="84" x2={p.x} y2="110" stroke={stroke} strokeWidth="1.9" />
                <circle cx={p.x} cy="110" r="2.8" fill={p.c} />
                {!compact && <text x={p.x} y="125" textAnchor="middle" fill={p.c} fontSize="8.8" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
          </g>
        );

      case 'lcd-16x4':
        return (
          <g>
            <rect x="34" y="20" width="172" height="78" rx="5" fill="rgba(34,197,94,0.12)" stroke={stroke} strokeWidth="2.1" />
            <rect x="46" y="30" width="148" height="46" rx="3" fill="rgba(34,197,94,0.18)" stroke="#22c55e" strokeWidth="1.5" />
            <text x="120" y="47" textAnchor="middle" fill="#4ade80" fontSize="9.5" fontWeight="800" direction="ltr">CIRCUITLOFT 16×4</text>
            <text x="120" y="62" textAnchor="middle" fill="#86efac" fontSize="8.2" fontWeight="700" direction="ltr">HD44780 LCD</text>
            {[
              { x: 52, l: 'VSS' },
              { x: 80, l: 'VDD' },
              { x: 108, l: 'RS/E' },
              { x: 144, l: 'D4..D7' },
              { x: 184, l: 'A/K' },
            ].map((p) => (
              <g key={p.l}>
                <line x1={p.x} y1="98" x2={p.x} y2="114" stroke={stroke} strokeWidth="1.8" />
                <circle cx={p.x} cy="114" r="2.6" fill={pinColor} />
                {!compact && <text x={p.x} y="127" textAnchor="middle" fill={pinColor} fontSize="8" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
          </g>
        );

      case 'oled-096':
        return (
          <g>
            <rect x="54" y="18" width="132" height="72" rx="5" fill="rgba(15,23,42,0.55)" stroke={accent} strokeWidth="2.1" />
            <rect x="64" y="26" width="112" height="12" rx="1.5" fill="rgba(250,204,21,0.22)" />
            <polyline points="68,72 86,62 104,68 126,50 148,58 170,44" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
            <text x="120" y="35" textAnchor="middle" fill="#facc15" fontSize="8" fontWeight="800" direction="ltr">SSD1306 128×64</text>
            {[
              { x: 76, l: 'GND', c: muted },
              { x: 105, l: 'VCC', c: '#ef4444' },
              { x: 135, l: 'SCL', c: '#facc15' },
              { x: 164, l: 'SDA', c: accent },
            ].map((p) => (
              <g key={p.l}>
                <line x1={p.x} y1="90" x2={p.x} y2="112" stroke={stroke} strokeWidth="1.9" />
                <circle cx={p.x} cy="112" r="2.8" fill={p.c} />
                {!compact && <text x={p.x} y="126" textAnchor="middle" fill={p.c} fontSize="8.8" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
          </g>
        );

      case 'hcsr04':
        return (
          <g>
            <rect x="44" y="22" width="152" height="62" rx="5" fill="none" stroke={stroke} strokeWidth="2.1" />
            <circle cx="82" cy="53" r="18" fill="none" stroke={accent} strokeWidth="2" />
            <circle cx="158" cy="53" r="18" fill="none" stroke={accent} strokeWidth="2" />
            <text x="82" y="56" textAnchor="middle" fill={accent} fontSize="10" fontWeight="800" direction="ltr">T</text>
            <text x="158" y="56" textAnchor="middle" fill={accent} fontSize="10" fontWeight="800" direction="ltr">R</text>
            <text x="120" y="56" textAnchor="middle" fill={muted} fontSize="8" fontWeight="700" direction="ltr">40kHz</text>
            {[
              { x: 74, l: 'VCC', c: '#ef4444' },
              { x: 104, l: 'TRIG', c: accent },
              { x: 136, l: 'ECHO', c: pinColor },
              { x: 166, l: 'GND', c: muted },
            ].map((p) => (
              <g key={p.l}>
                <line x1={p.x} y1="84" x2={p.x} y2="110" stroke={stroke} strokeWidth="1.9" />
                <circle cx={p.x} cy="110" r="2.8" fill={p.c} />
                {!compact && <text x={p.x} y="125" textAnchor="middle" fill={p.c} fontSize="8.5" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
          </g>
        );

      case 'pir-hcsr501':
        return (
          <g>
            <path d="M 74 74 A 46 42 0 0 1 166 74 Z" fill="rgba(255,255,255,0.08)" stroke={stroke} strokeWidth="2.1" />
            <rect x="64" y="74" width="112" height="16" rx="3" fill="none" stroke={stroke} strokeWidth="1.9" />
            <text x="120" y="62" textAnchor="middle" fill={accent} fontSize="10.5" fontWeight="800" direction="ltr">PIR IR</text>
            <path d="M 102 22 L 110 34 M 120 16 L 120 30 M 138 22 L 130 34" stroke="#f59e0b" strokeWidth="1.7" strokeLinecap="round" />
            {[
              { x: 90, l: 'VCC', c: '#ef4444' },
              { x: 120, l: 'OUT', c: pinColor },
              { x: 150, l: 'GND', c: muted },
            ].map((p) => (
              <g key={p.l}>
                <line x1={p.x} y1="90" x2={p.x} y2="112" stroke={stroke} strokeWidth="2" />
                <circle cx={p.x} cy="112" r="2.8" fill={p.c} />
                {!compact && <text x={p.x} y="126" textAnchor="middle" fill={p.c} fontSize="9" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
          </g>
        );

      case 'servo-sg90':
        return (
          <g>
            <rect x="64" y="20" width="112" height="68" rx="6" fill="rgba(59,130,246,0.12)" stroke={stroke} strokeWidth="2.1" />
            <circle cx="120" cy="54" r="22" fill="none" stroke={accent} strokeWidth="2" />
            <text x="120" y="58" textAnchor="middle" fill={stroke} fontSize="13" fontWeight="800" direction="ltr">M</text>
            <path d="M 152 38 A 14 14 0 0 1 164 52" fill="none" stroke="#f59e0b" strokeWidth="1.9" strokeLinecap="round" />
            {[
              { x: 90, l: 'GND', c: muted },
              { x: 120, l: 'VCC', c: '#ef4444' },
              { x: 150, l: 'PWM', c: '#f59e0b' },
            ].map((p) => (
              <g key={p.l}>
                <line x1={p.x} y1="88" x2={p.x} y2="112" stroke={stroke} strokeWidth="2" />
                <circle cx={p.x} cy="112" r="2.8" fill={p.c} />
                {!compact && <text x={p.x} y="126" textAnchor="middle" fill={p.c} fontSize="9" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
          </g>
        );

      case 'relay-1ch':
        return (
          <g>
            <rect x="44" y="18" width="152" height="90" rx="5" fill="none" stroke={stroke} strokeWidth="2" />
            {/* Coil on left */}
            <rect x="60" y="40" width="24" height="44" rx="2" fill="none" stroke={accent} strokeWidth="2" />
            <line x1="60" y1="84" x2="84" y2="40" stroke={accent} strokeWidth="1.4" />
            <line x1="98" y1="30" x2="98" y2="96" stroke={muted} strokeWidth="1.2" strokeDasharray="3 3" />
            {/* SPDT Switch on right */}
            <circle cx="118" cy="62" r="3" fill={pinColor} />
            <circle cx="164" cy="40" r="3" fill={accent} />
            <circle cx="164" cy="84" r="3" fill={muted} />
            <line x1="118" y1="62" x2="160" y2="80" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" />
            <line x1="22" y1="44" x2="60" y2="44" stroke={stroke} strokeWidth="1.8" />
            <line x1="22" y1="62" x2="60" y2="62" stroke={stroke} strokeWidth="1.8" />
            <line x1="22" y1="80" x2="60" y2="80" stroke={stroke} strokeWidth="1.8" />
            <line x1="164" y1="40" x2="216" y2="40" stroke={stroke} strokeWidth="1.8" />
            <line x1="164" y1="62" x2="216" y2="62" stroke={stroke} strokeWidth="1.8" />
            <line x1="164" y1="84" x2="216" y2="84" stroke={stroke} strokeWidth="1.8" />
            {!compact && (
              <>
                <text x="16" y="47" textAnchor="end" fill="#ef4444" fontSize="8" fontWeight="700" direction="ltr">VCC</text>
                <text x="16" y="65" textAnchor="end" fill={pinColor} fontSize="8" fontWeight="700" direction="ltr">IN</text>
                <text x="16" y="83" textAnchor="end" fill={muted} fontSize="8" fontWeight="700" direction="ltr">GND</text>
                <text x="220" y="43" fill={accent} fontSize="8.5" fontWeight="700" direction="ltr">NO</text>
                <text x="220" y="65" fill={pinColor} fontSize="8.5" fontWeight="700" direction="ltr">COM</text>
                <text x="220" y="87" fill={muted} fontSize="8.5" fontWeight="700" direction="ltr">NC</text>
                <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">5V SPDT RELAY • 10A 250VAC</text>
              </>
            )}
          </g>
        );

      case 'buzzer-5v':
        return (
          <g>
            <path d="M 86 78 L 86 48 A 34 28 0 0 1 154 48 L 154 78 Z" fill="none" stroke={stroke} strokeWidth="2.2" />
            <path d="M 164 42 Q 174 52 164 62 M 172 35 Q 186 52 172 69" fill="none" stroke={accent} strokeWidth="1.9" strokeLinecap="round" />
            <text x="120" y="62" textAnchor="middle" fill={accent} fontSize="10" fontWeight="800" direction="ltr">2.4kHz</text>
            {[
              { x: 96, l: 'VCC', c: '#ef4444' },
              { x: 120, l: 'IO', c: pinColor },
              { x: 144, l: 'GND', c: muted },
            ].map((p) => (
              <g key={p.l}>
                <line x1={p.x} y1="78" x2={p.x} y2="110" stroke={stroke} strokeWidth="2" />
                <circle cx={p.x} cy="110" r="2.8" fill={p.c} />
                {!compact && <text x={p.x} y="125" textAnchor="middle" fill={p.c} fontSize="9" fontWeight="700" direction="ltr">{p.l}</text>}
              </g>
            ))}
          </g>
        );

      // ==================== PHASE 14: IEEE LOGIC GATES & COMMERCIAL SYMBOLS ====================
      case 'gate-not':
        return (
          <g>
            <line x1="28" y1="68" x2="82" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <polygon points="82,38 82,98 148,68" fill="rgba(167,139,250,0.10)" stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" />
            <circle cx="157" cy="68" r="8" fill="none" stroke={accent} strokeWidth="2.6" />
            <line x1="165" y1="68" x2="212" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="28" cy="68" r="3.4" fill={pinColor} />
            <circle cx="212" cy="68" r="3.4" fill={accent} />
            {!compact && (
              <>
                <text x="28" y="55" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">A</text>
                <text x="212" y="55" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700" direction="ltr">Y = Ā</text>
                <text x="120" y="22" textAnchor="middle" fill={accent} fontSize="11.5" fontWeight="800" direction="ltr">{partLabel || '74HC04'} • NOT</text>
                <text x="120" y="122" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">IEEE INVERTER GATE (HEX)</text>
              </>
            )}
          </g>
        );

      case 'gate-and':
      case 'gate-nand': {
        const isNand = symbolId === 'gate-nand';
        return (
          <g>
            <line x1="26" y1="48" x2="78" y2="48" stroke={stroke} strokeWidth="2.6" />
            <line x1="26" y1="88" x2="78" y2="88" stroke={stroke} strokeWidth="2.6" />
            <path
              d={isNand ? 'M 78 34 L 116 34 A 34 34 0 0 1 116 102 L 78 102 Z' : 'M 78 34 L 124 34 A 34 34 0 0 1 124 102 L 78 102 Z'}
              fill="rgba(167,139,250,0.10)"
              stroke={stroke}
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            {isNand ? (
              <>
                <circle cx="159" cy="68" r="8" fill="none" stroke={accent} strokeWidth="2.6" />
                <line x1="167" y1="68" x2="214" y2="68" stroke={stroke} strokeWidth="2.6" />
              </>
            ) : (
              <line x1="158" y1="68" x2="214" y2="68" stroke={stroke} strokeWidth="2.6" />
            )}
            <circle cx="26" cy="48" r="3.4" fill={pinColor} />
            <circle cx="26" cy="88" r="3.4" fill={pinColor} />
            <circle cx="214" cy="68" r="3.4" fill={accent} />
            {!compact && (
              <>
                <text x="26" y="38" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">A</text>
                <text x="26" y="106" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">B</text>
                <text x="214" y="56" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700" direction="ltr">Y</text>
                <text x="120" y="21" textAnchor="middle" fill={accent} fontSize="11.5" fontWeight="800" direction="ltr">
                  {partLabel || (isNand ? '74HC00' : '74HC08')} • {isNand ? 'NAND' : 'AND'}
                </text>
                <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                  {isNand ? 'Y = (A · B)̅  • QUAD 2-IN NAND' : 'Y = A · B  • QUAD 2-IN AND'}
                </text>
              </>
            )}
          </g>
        );
      }

      case 'gate-or':
      case 'gate-nor':
      case 'gate-xor':
      case 'gate-xnor': {
        const isInv = symbolId === 'gate-nor' || symbolId === 'gate-xnor';
        const isXor = symbolId === 'gate-xor' || symbolId === 'gate-xnor';
        const tipX = isInv ? 152 : 162;
        const leftX = isXor ? 82 : 74;
        return (
          <g>
            <line x1="26" y1="48" x2={isXor ? 76 : 82} y2="48" stroke={stroke} strokeWidth="2.6" />
            <line x1="26" y1="88" x2={isXor ? 76 : 82} y2="88" stroke={stroke} strokeWidth="2.6" />
            {isXor && (
              <path d="M 70 34 Q 90 68 70 102" fill="none" stroke={stroke} strokeWidth="2.8" strokeLinecap="round" />
            )}
            <path
              d={`M ${leftX} 34 Q 124 34 ${tipX} 68 Q 124 102 ${leftX} 102 Q ${leftX + 20} 68 ${leftX} 34 Z`}
              fill="rgba(167,139,250,0.10)"
              stroke={stroke}
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            {isInv ? (
              <>
                <circle cx="161" cy="68" r="8" fill="none" stroke={accent} strokeWidth="2.6" />
                <line x1="169" y1="68" x2="214" y2="68" stroke={stroke} strokeWidth="2.6" />
              </>
            ) : (
              <line x1={tipX} y1="68" x2="214" y2="68" stroke={stroke} strokeWidth="2.6" />
            )}
            <circle cx="26" cy="48" r="3.4" fill={pinColor} />
            <circle cx="26" cy="88" r="3.4" fill={pinColor} />
            <circle cx="214" cy="68" r="3.4" fill={accent} />
            {!compact && (
              <>
                <text x="26" y="38" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">A</text>
                <text x="26" y="106" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">B</text>
                <text x="214" y="56" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700" direction="ltr">Y</text>
                <text x="120" y="21" textAnchor="middle" fill={accent} fontSize="11.5" fontWeight="800" direction="ltr">
                  {partLabel || symbolId.toUpperCase()} • {symbolId.replace('gate-', '').toUpperCase()}
                </text>
                <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                  {symbolId === 'gate-or'
                    ? 'Y = A + B  • QUAD 2-IN OR'
                    : symbolId === 'gate-nor'
                      ? 'Y = (A + B)̅  • QUAD 2-IN NOR'
                      : symbolId === 'gate-xor'
                        ? 'Y = A ⊕ B  • QUAD 2-IN XOR'
                        : 'Y = (A ⊕ B)̅  • QUAD 2-IN XNOR'}
                </text>
              </>
            )}
          </g>
        );
      }

      case 'ic-74hc74':
      case 'ic-74hc90':
      case 'ic-cd4511':
      case 'ic-cd4026': {
        const meta: Record<string, { title: string; sub: string; left: string[]; right: string[] }> = {
          'ic-74hc74': { title: '74HC74', sub: 'DUAL D-FF', left: ['D', 'CLK', 'PR', 'CLR'], right: ['Q', 'Q̅', 'VCC', 'GND'] },
          'ic-74hc90': { title: '74HC90', sub: 'BCD ÷10', left: ['CKA', 'CKB', 'R01', 'R02'], right: ['QA', 'QB', 'QC', 'QD'] },
          'ic-cd4511': { title: 'CD4511', sub: 'BCD→7SEG', left: ['A', 'B', 'C', 'D'], right: ['a–c', 'd–e', 'f–g', 'LT/BL'] },
          'ic-cd4026': { title: 'CD4026', sub: 'CNT+7SEG', left: ['CLK', 'CKI', 'RST', 'DE'], right: ['a–d', 'e–g', 'CO', 'VCC'] },
        };
        const m = meta[symbolId];
        return (
          <g>
            <rect x="64" y="16" width="112" height="104" rx="6" fill="rgba(167,139,250,0.10)" stroke={stroke} strokeWidth="2.4" />
            {[34, 56, 78, 100].map((y, idx) => (
              <g key={y}>
                <line x1="26" y1={y} x2="64" y2={y} stroke={stroke} strokeWidth="2.1" />
                <circle cx="26" cy={y} r="3" fill={pinColor} />
                <line x1="176" y1={y} x2="214" y2={y} stroke={stroke} strokeWidth="2.1" />
                <circle cx="214" cy={y} r="3" fill={accent} />
                {!compact && (
                  <>
                    <text x="70" y={y + 3.5} fill={pinColor} fontSize="8.8" fontWeight="700" direction="ltr">{m.left[idx]}</text>
                    <text x="170" y={y + 3.5} textAnchor="end" fill={accent} fontSize="8.8" fontWeight="700" direction="ltr">{m.right[idx]}</text>
                  </>
                )}
              </g>
            ))}
            <text x="120" y="64" textAnchor="middle" fill={accent} fontSize="11.5" fontWeight="800" direction="ltr">{m.title}</text>
            <text x="120" y="79" textAnchor="middle" fill={muted} fontSize="8.5" fontWeight="700" direction="ltr">{m.sub}</text>
          </g>
        );
      }

      case 'display-7seg': {
        const isBcd4 = Boolean(partLabel && partLabel.toUpperCase().includes('BCD4'));
        if (isBcd4) {
          return (
            <g>
              <rect x="76" y="14" width="112" height="104" rx="6" fill="rgba(15,23,42,0.78)" stroke={stroke} strokeWidth="2.2" />
              <text x="132" y="27" textAnchor="middle" fill={accent} fontSize="8.5" fontWeight="800" direction="ltr">BCD4 → HEX (0–F)</text>
              {/* Classic 7-segment red LED figure-8 */}
              <path d="M 116 37 L 148 37" stroke="#ef4444" strokeWidth="4.6" strokeLinecap="round" />
              <path d="M 152 41 L 152 64" stroke="#ef4444" strokeWidth="4.6" strokeLinecap="round" />
              <path d="M 152 72 L 152 95" stroke="#ef4444" strokeWidth="4.6" strokeLinecap="round" />
              <path d="M 116 99 L 148 99" stroke="#ef4444" strokeWidth="4.6" strokeLinecap="round" />
              <path d="M 112 72 L 112 95" stroke="#ef4444" strokeWidth="4.6" strokeLinecap="round" />
              <path d="M 112 41 L 112 64" stroke="#ef4444" strokeWidth="4.6" strokeLinecap="round" />
              <path d="M 117 68 L 147 68" stroke="#ef4444" strokeWidth="4.6" strokeLinecap="round" opacity="0.55" />
              {[34, 56, 78, 100].map((y, idx) => (
                <g key={y}>
                  <line x1="36" y1={y} x2="76" y2={y} stroke={stroke} strokeWidth="2.1" />
                  <circle cx="36" cy={y} r="3" fill={pinColor} />
                  {!compact && (
                    <text x="30" y={y + 3.5} textAnchor="end" fill={pinColor} fontSize="9.2" fontWeight="800" direction="ltr">
                      {['A(1)', 'B(2)', 'C(4)', 'D(8)'][idx]}
                    </text>
                  )}
                </g>
              ))}
              {!compact && (
                <text x="132" y="131" textAnchor="middle" fill={muted} fontSize="9" direction="ltr">
                  4-PIN INTEGRATED BCD DECODER DISPLAY
                </text>
              )}
            </g>
          );
        }
        return (
          <g>
            <rect x="70" y="14" width="100" height="108" rx="6" fill="rgba(15,23,42,0.72)" stroke={stroke} strokeWidth="2.2" />
            {/* Classic 7-segment red LED figure-8 */}
            <path d="M 102 30 L 138 30" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" />
            <path d="M 142 35 L 142 62" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" />
            <path d="M 142 74 L 142 101" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" />
            <path d="M 102 106 L 138 106" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" />
            <path d="M 98 74 L 98 101" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" />
            <path d="M 98 35 L 98 62" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" />
            <path d="M 103 68 L 137 68" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" opacity="0.45" />
            <circle cx="155" cy="105" r="3.5" fill="#ef4444" />
            {[32, 54, 76, 98].map((y, idx) => (
              <g key={y}>
                <line x1="36" y1={y} x2="70" y2={y} stroke={stroke} strokeWidth="1.9" />
                <circle cx="36" cy={y} r="2.6" fill={pinColor} />
                <line x1="170" y1={y} x2="204" y2={y} stroke={stroke} strokeWidth="1.9" />
                <circle cx="204" cy={y} r="2.6" fill={accent} />
                {!compact && (
                  <>
                    <text x="30" y={y + 3} textAnchor="end" fill={pinColor} fontSize="8.5" fontWeight="700" direction="ltr">{['a', 'b', 'c', 'd'][idx]}</text>
                    <text x="210" y={y + 3} fill={accent} fontSize="8.5" fontWeight="700" direction="ltr">{['e', 'f', 'g', 'COM'][idx]}</text>
                  </>
                )}
              </g>
            ))}
          </g>
        );
      }

      case 'led-rgb':
        return (
          <g>
            {[
              { y: 36, c: '#ef4444', l: 'R' },
              { y: 68, c: '#22c55e', l: 'G' },
              { y: 100, c: '#3b82f6', l: 'B' },
            ].map((ch) => (
              <g key={ch.l}>
                <line x1="28" y1={ch.y} x2="96" y2={ch.y} stroke={ch.c} strokeWidth="2.4" />
                <polygon points={`96,${ch.y - 12} 96,${ch.y + 12} 128,${ch.y}`} fill={`${ch.c}33`} stroke={ch.c} strokeWidth="2.2" />
                <circle cx="28" cy={ch.y} r="3.2" fill={ch.c} />
                {!compact && <text x="20" y={ch.y + 4} textAnchor="end" fill={ch.c} fontSize="10.5" fontWeight="800" direction="ltr">{ch.l}</text>}
              </g>
            ))}
            <line x1="130" y1="22" x2="130" y2="114" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
            <line x1="130" y1="68" x2="212" y2="68" stroke={stroke} strokeWidth="2.6" />
            <circle cx="212" cy="68" r="3.4" fill={accent} />
            {!compact && <text x="212" y="55" textAnchor="middle" fill={accent} fontSize="10" fontWeight="700" direction="ltr">GND (CC)</text>}
          </g>
        );

      case 'sensor-ldr':
        return (
          <g>
            <circle cx="120" cy="70" r="38" fill="none" stroke={muted} strokeWidth="2" />
            <line x1="22" y1="70" x2="72" y2="70" stroke={stroke} strokeWidth="2.6" />
            <line x1="168" y1="70" x2="218" y2="70" stroke={stroke} strokeWidth="2.6" />
            <polyline points="72,70 80,56 96,84 112,56 128,84 144,56 160,84 168,70" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" />
            {/* Incoming photon arrows */}
            <g stroke="#f59e0b" strokeWidth="2.2" strokeLinecap="round">
              <line x1="86" y1="16" x2="104" y2="34" />
              <polygon points="107,37 98,35 105,28" fill="#f59e0b" stroke="none" />
              <line x1="104" y1="12" x2="122" y2="30" />
              <polygon points="125,33 116,31 123,24" fill="#f59e0b" stroke="none" />
            </g>
            <circle cx="22" cy="70" r="3.4" fill={pinColor} />
            <circle cx="218" cy="70" r="3.4" fill={pinColor} />
            {!compact && <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">GL5528 CdS LDR • 1–1000 lux</text>}
          </g>
        );

      case 'sensor-ntc':
        return (
          <g>
            <line x1="22" y1="68" x2="66" y2="68" stroke={stroke} strokeWidth="2.6" />
            <line x1="174" y1="68" x2="218" y2="68" stroke={stroke} strokeWidth="2.6" />
            <polyline points="66,68 75,52 93,84 111,52 129,84 147,52 165,84 174,68" fill="none" stroke={stroke} strokeWidth="2.7" strokeLinejoin="round" />
            <path d="M 74 98 L 94 98 L 152 38" fill="none" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
            <text x="164" y="42" fill={accent} fontSize="12" fontWeight="800" direction="ltr">−t°</text>
            <circle cx="22" cy="68" r="3.4" fill={pinColor} />
            <circle cx="218" cy="68" r="3.4" fill={pinColor} />
            {!compact && <text x="120" y="122" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">MF52-103 NTC • 10 kΩ (B=3950K)</text>}
          </g>
        );

      case 'reg-lm7805':
        return (
          <g>
            <rect x="68" y="24" width="104" height="68" rx="6" fill="rgba(56,189,248,0.10)" stroke={stroke} strokeWidth="2.5" />
            <line x1="22" y1="58" x2="68" y2="58" stroke="#ef4444" strokeWidth="2.6" />
            <line x1="172" y1="58" x2="218" y2="58" stroke={pinColor} strokeWidth="2.6" />
            <line x1="120" y1="92" x2="120" y2="120" stroke={muted} strokeWidth="2.6" />
            <circle cx="22" cy="58" r="3.4" fill="#ef4444" />
            <circle cx="218" cy="58" r="3.4" fill={pinColor} />
            <circle cx="120" cy="120" r="3.4" fill={muted} />
            <text x="120" y="54" textAnchor="middle" fill={accent} fontSize="12.5" fontWeight="800" direction="ltr">LM7805</text>
            <text x="120" y="72" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="700" direction="ltr">+5.0 V • 1.5 A</text>
            {!compact && (
              <>
                <text x="22" y="46" textAnchor="middle" fill="#ef4444" fontSize="10" fontWeight="700" direction="ltr">1:IN</text>
                <text x="218" y="46" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="700" direction="ltr">3:OUT</text>
                <text x="134" y="118" fill={muted} fontSize="10" fontWeight="700" direction="ltr">2:GND</text>
              </>
            )}
          </g>
        );

      case 'battery-9v':
        return (
          <g>
            <line x1="24" y1="68" x2="88" y2="68" stroke="#ef4444" strokeWidth="2.6" />
            <line x1="152" y1="68" x2="216" y2="68" stroke={stroke} strokeWidth="2.6" />
            <line x1="88" y1="36" x2="88" y2="100" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" />
            <line x1="108" y1="50" x2="108" y2="86" stroke={stroke} strokeWidth="5" strokeLinecap="round" />
            <line x1="132" y1="36" x2="132" y2="100" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" />
            <line x1="152" y1="50" x2="152" y2="86" stroke={stroke} strokeWidth="5" strokeLinecap="round" />
            <circle cx="24" cy="68" r="3.4" fill="#ef4444" />
            <circle cx="216" cy="68" r="3.4" fill={accent} />
            {!compact && (
              <>
                <text x="64" y="46" fill="#ef4444" fontSize="15" fontWeight="800" direction="ltr">+</text>
                <text x="170" y="47" fill={muted} fontSize="16" fontWeight="800" direction="ltr">−</text>
                <text x="120" y="22" textAnchor="middle" fill={accent} fontSize="12" fontWeight="800" direction="ltr">9.0 V • 6F22</text>
                <text x="120" y="122" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">DC ALKALINE BATTERY (R_int = 1.5 Ω)</text>
              </>
            )}
          </g>
        );

      case 'switch-spdt':
        return (
          <g>
            <line x1="24" y1="68" x2="86" y2="68" stroke={stroke} strokeWidth="2.6" />
            <line x1="152" y1="42" x2="216" y2="42" stroke={stroke} strokeWidth="2.6" />
            <line x1="152" y1="94" x2="216" y2="94" stroke={stroke} strokeWidth="2.6" />
            <circle cx="86" cy="68" r="4.5" fill="none" stroke={stroke} strokeWidth="2.4" />
            <circle cx="152" cy="42" r="4.5" fill="none" stroke={stroke} strokeWidth="2.4" />
            <circle cx="152" cy="94" r="4.5" fill="none" stroke={stroke} strokeWidth="2.4" />
            <line x1="90" y1="66" x2="148" y2="44" stroke={pinColor} strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="24" cy="68" r="3.4" fill={pinColor} />
            <circle cx="216" cy="42" r="3.4" fill={accent} />
            <circle cx="216" cy="94" r="3.4" fill={muted} />
            {!compact && (
              <>
                <text x="24" y="54" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="700" direction="ltr">COM</text>
                <text x="216" y="31" textAnchor="middle" fill={accent} fontSize="10" fontWeight="700" direction="ltr">1 (L)</text>
                <text x="216" y="112" textAnchor="middle" fill={muted} fontSize="10" fontWeight="700" direction="ltr">2 (R)</text>
                <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">SPDT SLIDE SWITCH • SS12D00</text>
              </>
            )}
          </g>
        );

      case 'switch-dip4':
        return (
          <g>
            <rect x="64" y="16" width="112" height="104" rx="6" fill="rgba(56,189,248,0.08)" stroke={stroke} strokeWidth="2.2" />
            {[34, 56, 78, 100].map((y, idx) => (
              <g key={y}>
                <line x1="26" y1={y} x2="88" y2={y} stroke={stroke} strokeWidth="2.1" />
                <line x1="152" y1={y} x2="214" y2={y} stroke={stroke} strokeWidth="2.1" />
                <circle cx="88" cy={y} r="3" fill={pinColor} />
                <circle cx="152" cy={y} r="3" fill={accent} />
                <line x1="90" y1={y} x2="146" y2={idx % 2 === 0 ? y - 8 : y} stroke={idx % 2 === 0 ? '#f59e0b' : pinColor} strokeWidth="2.4" strokeLinecap="round" />
                <circle cx="26" cy={y} r="3" fill={pinColor} />
                <circle cx="214" cy={y} r="3" fill={accent} />
                {!compact && (
                  <>
                    <text x="18" y={y + 3} textAnchor="end" fill={pinColor} fontSize="9" fontWeight="700" direction="ltr">{idx + 1}A</text>
                    <text x="222" y={y + 3} fill={accent} fontSize="9" fontWeight="700" direction="ltr">{idx + 1}B</text>
                  </>
                )}
              </g>
            ))}
          </g>
        );

      case 'motor-dc':
        return (
          <g>
            <line x1="24" y1="68" x2="72" y2="68" stroke="#ef4444" strokeWidth="2.6" />
            <line x1="168" y1="68" x2="216" y2="68" stroke={stroke} strokeWidth="2.6" />
            <rect x="72" y="56" width="10" height="24" rx="2" fill="#f59e0b" stroke={stroke} strokeWidth="1.8" />
            <rect x="158" y="56" width="10" height="24" rx="2" fill="#f59e0b" stroke={stroke} strokeWidth="1.8" />
            <circle cx="120" cy="68" r="38" fill="rgba(56,189,248,0.10)" stroke={stroke} strokeWidth="2.8" />
            <text x="120" y="77" textAnchor="middle" fill={accent} fontSize="28" fontWeight="800" direction="ltr">M</text>
            <circle cx="24" cy="68" r="3.4" fill="#ef4444" />
            <circle cx="216" cy="68" r="3.4" fill={accent} />
            {!compact && (
              <>
                <text x="44" y="56" fill="#ef4444" fontSize="13" fontWeight="800" direction="ltr">+</text>
                <text x="192" y="56" fill={muted} fontSize="14" fontWeight="800" direction="ltr">−</text>
                <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">BRUSHED DC MOTOR • FA-130 (6V)</text>
              </>
            )}
          </g>
        );

      case 'motor-gearbox':
        return (
          <g>
            <line x1="24" y1="68" x2="58" y2="68" stroke="#ef4444" strokeWidth="2.6" />
            <line x1="182" y1="68" x2="216" y2="68" stroke={stroke} strokeWidth="2.6" />
            <rect x="58" y="34" width="124" height="68" rx="10" fill="rgba(234,179,8,0.14)" stroke="#eab308" strokeWidth="2.4" />
            <circle cx="96" cy="68" r="24" fill="rgba(56,189,248,0.10)" stroke={stroke} strokeWidth="2.2" />
            <text x="96" y="76" textAnchor="middle" fill="#eab308" fontSize="22" fontWeight="800" direction="ltr">M</text>
            <circle cx="148" cy="68" r="18" fill="none" stroke={stroke} strokeWidth="2.2" strokeDasharray="5 3" />
            <text x="148" y="72" textAnchor="middle" fill={muted} fontSize="10" fontWeight="800" direction="ltr">1:48</text>
            {!compact && (
              <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">TT GEARED DC MOTOR • 1:48 (6V)</text>
            )}
          </g>
        );

      case 'motor-stepper':
        return (
          <g>
            <line x1="120" y1="14" x2="120" y2="34" stroke="#ef4444" strokeWidth="2.4" />
            {[42, 58, 74, 90].map((y, i) => (
              <g key={i}>
                <line x1="30" y1={y} x2="72" y2={y} stroke={stroke} strokeWidth="2.2" />
                <text x="64" y={y - 3} textAnchor="end" fill={muted} fontSize="9" fontWeight="700" direction="ltr">{`IN${i + 1}`}</text>
              </g>
            ))}
            <rect x="72" y="34" width="116" height="68" rx="10" fill="rgba(56,189,248,0.08)" stroke={stroke} strokeWidth="2.4" />
            <circle cx="132" cy="68" r="24" fill="rgba(56,189,248,0.14)" stroke={accent} strokeWidth="2.4" />
            <text x="132" y="73" textAnchor="middle" fill={accent} fontSize="14" fontWeight="800" direction="ltr">STEP</text>
            {!compact && (
              <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">UNIPOLAR STEPPER • 28BYJ-48 (5V)</text>
            )}
          </g>
        );

      case 'motor-bldc-fan':
        return (
          <g>
            <line x1="24" y1="68" x2="72" y2="68" stroke="#ef4444" strokeWidth="2.6" />
            <line x1="168" y1="68" x2="216" y2="68" stroke={stroke} strokeWidth="2.6" />
            <rect x="72" y="24" width="96" height="88" rx="10" fill="rgba(34,211,238,0.08)" stroke={stroke} strokeWidth="2.4" />
            <circle cx="120" cy="68" r="32" fill="none" stroke={accent} strokeWidth="2.2" />
            <path d="M 120 68 L 104 50 M 120 68 L 138 54 M 120 68 L 134 86 M 120 68 L 102 82" stroke={accent} strokeWidth="4.2" strokeLinecap="round" />
            <circle cx="120" cy="68" r="7" fill={accent} />
            {!compact && (
              <text x="120" y="126" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                {partLabel ? `${partLabel} • BLDC COOLING FAN` : 'BLDC COOLING FAN'}
              </text>
            )}
          </g>
        );

      case 'cooling-pad-to220':
        return (
          <g>
            {/* Standard IEEE-style Heatsink Finned Thermal Dissipation Symbol (TO-220) */}
            <rect x="78" y="34" width="84" height="58" rx="6" fill="rgba(56,189,248,0.12)" stroke="#38bdf8" strokeWidth="2.2" />
            <path d="M 90 92 L 90 48 L 102 48 L 102 82 L 114 82 L 114 48 L 126 48 L 126 82 L 138 82 L 138 48 L 150 48 L 150 92" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M 102 28 Q 105 20 102 14 M 120 28 Q 123 20 120 14 M 138 28 Q 141 20 138 14" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
            {!compact && (
              <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">TO-220 HEATSINK • 11 °C/W</text>
            )}
          </g>
        );

      case 'cooling-pad-board':
        return (
          <g>
            {/* Board-Sized Extruded Thermal Pad + Fan-Mount Thermal Symbol */}
            <rect x="44" y="36" width="152" height="56" rx="8" fill="rgba(56,189,248,0.14)" stroke="#38bdf8" strokeWidth="2.2" />
            <path d="M 58 84 L 58 52 L 72 52 L 72 78 L 86 78 L 86 52 L 100 52 L 100 78 L 114 78 L 114 52 L 128 52 L 128 78 L 142 78 L 142 52 L 156 52 L 156 78 L 170 78 L 170 52 L 182 52 L 182 84" fill="none" stroke={stroke} strokeWidth="2.1" strokeLinejoin="round" />
            <path d="M 88 30 Q 92 22 88 15 M 120 30 Q 124 22 120 15 M 152 30 Q 156 22 152 15" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
            {!compact && (
              <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">BOARD COOLING PAD • 80×55mm</text>
            )}
          </g>
        );

      case 'scene-object': {
        const isCandle = Boolean(partLabel && partLabel.toUpperCase().includes('CANDLE'));
        const isCursorLight = Boolean(partLabel && partLabel.toUpperCase().includes('FLASH'));
        if (isCandle || isCursorLight) {
          const tint = isCandle ? '#fbbf24' : '#38bdf8';
          return (
            <g>
              <circle cx="120" cy="58" r="24" fill={isCandle ? 'rgba(251,191,36,0.16)' : 'rgba(56,189,248,0.16)'} stroke={tint} strokeWidth="2.2" />
              {isCandle ? (
                <path d="M 120 40 C 128 50, 128 65, 120 71 C 112 65, 112 50, 120 40 Z" fill={tint} opacity="0.85" />
              ) : (
                <>
                  <polygon points="108,46 132,46 126,64 114,64" fill="none" stroke={tint} strokeWidth="2.2" />
                  <path d="M 110 72 L 102 92 M 120 74 L 120 96 M 130 72 L 138 92" stroke={tint} strokeWidth="2" strokeLinecap="round" />
                </>
              )}
              <path d="M 86 58 L 72 58 M 154 58 L 168 58 M 96 36 L 86 26 M 144 36 L 154 26" stroke={tint} strokeWidth="2" strokeLinecap="round" />
              {!compact && (
                <text x="120" y="126" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                  {isCandle ? 'FIXED OPTICAL SOURCE • 350 LUX' : 'CURSOR BEAM SOURCE • 900 LUX'}
                </text>
              )}
            </g>
          );
        }
        return (
          <g>
            {/* Isometric 3D wireframe target + acoustic wave reflection arrows */}
            <polygon points="120,24 166,46 120,68 74,46" fill="rgba(236,72,153,0.16)" stroke="#ec4899" strokeWidth="2.2" strokeLinejoin="round" />
            <polygon points="74,46 120,68 120,110 74,88" fill="rgba(56,189,248,0.12)" stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
            <polygon points="166,46 120,68 120,110 166,88" fill="rgba(56,189,248,0.22)" stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
            <path d="M 38 56 Q 48 68 38 80 M 48 48 Q 62 68 48 88" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" />
            {!compact && (
              <text x="120" y="126" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                3D PHYSICAL TARGET • RAYCAST OBJECT
              </text>
            )}
          </g>
        );
      }

      case 'resistor-shunt-kelvin':
        return (
          <g>
            {/* Main Force Current Path (F+ -> F-) */}
            <line x1="20" y1="54" x2="64" y2="54" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
            <line x1="176" y1="54" x2="220" y2="54" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
            <polyline
              points="64,54 73,40 91,68 109,40 127,68 145,40 163,68 176,54"
              fill="none"
              stroke={stroke}
              strokeWidth="2.8"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {/* Kelvin Sense Taps (S+, S-) */}
            <polyline points="64,54 64,98 84,98" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" />
            <polyline points="176,54 176,98 156,98" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" />
            <circle cx="20" cy="54" r="3.6" fill="#ef4444" />
            <circle cx="220" cy="54" r="3.6" fill={pinColor} />
            <circle cx="84" cy="98" r="3.4" fill={accent} />
            <circle cx="156" cy="98" r="3.4" fill={accent} />
            {!compact && (
              <>
                <text x="20" y="42" textAnchor="middle" fill="#ef4444" fontSize="10.5" fontWeight="700" direction="ltr">F+</text>
                <text x="220" y="42" textAnchor="middle" fill={pinColor} fontSize="10.5" fontWeight="700" direction="ltr">F−</text>
                <text x="84" y="114" textAnchor="middle" fill={accent} fontSize="10.5" fontWeight="700" direction="ltr">S+</text>
                <text x="156" y="114" textAnchor="middle" fill={accent} fontSize="10.5" fontWeight="700" direction="ltr">S−</text>
                <text x="120" y="25" textAnchor="middle" fill={accent} fontSize="12.5" fontWeight="700" direction="ltr">
                  {valueLabel || '0.1 Ω'}
                </text>
                <text x="120" y="128" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                  4-WIRE KELVIN SHUNT
                </text>
              </>
            )}
          </g>
        );

      case 'resistor-fusible':
        return (
          <g>
            <line x1="20" y1="68" x2="64" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="176" y1="68" x2="220" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <rect x="58" y="42" width="124" height="52" rx="6" fill="none" stroke="#f59e0b" strokeWidth="1.6" strokeDasharray="5 3" />
            <polyline
              points="64,68 73,53 91,83 109,53 127,83 145,53 163,83 176,68"
              fill="none"
              stroke={stroke}
              strokeWidth="2.8"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <circle cx="20" cy="68" r="3.6" fill={pinColor} />
            <circle cx="220" cy="68" r="3.6" fill={pinColor} />
            {!compact && (
              <>
                <text x="20" y="55" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">1</text>
                <text x="220" y="55" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">2</text>
                <text x="120" y="29" textAnchor="middle" fill="#f59e0b" fontSize="12.5" fontWeight="700" direction="ltr">
                  {valueLabel || '10 Ω'} • FUSIBLE
                </text>
                <text x="120" y="114" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  FLAMEPROOF FUSIBLE RESISTOR
                </text>
              </>
            )}
          </g>
        );

      case 'inductor-cmc':
        return (
          <g>
            {/* Top Winding L1 */}
            <line x1="22" y1="44" x2="58" y2="44" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
            <path
              d="M 58 44 A 15.5 15.5 0 0 1 89 44 A 15.5 15.5 0 0 1 120 44 A 15.5 15.5 0 0 1 151 44 A 15.5 15.5 0 0 1 182 44"
              fill="none"
              stroke={stroke}
              strokeWidth="2.6"
            />
            <line x1="182" y1="44" x2="218" y2="44" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
            {/* Coupled Ferrite Core Bars */}
            <line x1="58" y1="58" x2="182" y2="58" stroke={accent} strokeWidth="2.4" />
            <line x1="58" y1="66" x2="182" y2="66" stroke={accent} strokeWidth="2.4" />
            {/* Bottom Winding L2 */}
            <line x1="22" y1="80" x2="58" y2="80" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
            <path
              d="M 58 80 A 15.5 15.5 0 0 0 89 80 A 15.5 15.5 0 0 0 120 80 A 15.5 15.5 0 0 0 151 80 A 15.5 15.5 0 0 0 182 80"
              fill="none"
              stroke={stroke}
              strokeWidth="2.6"
            />
            <line x1="182" y1="80" x2="218" y2="80" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
            {/* Phase Polarity Dots */}
            <circle cx="64" cy="34" r="2.8" fill={accent} />
            <circle cx="64" cy="90" r="2.8" fill={accent} />
            <circle cx="22" cy="44" r="3.4" fill={pinColor} />
            <circle cx="218" cy="44" r="3.4" fill={pinColor} />
            <circle cx="22" cy="80" r="3.4" fill={pinColor} />
            <circle cx="218" cy="80" r="3.4" fill={pinColor} />
            {!compact && (
              <>
                <text x="22" y="34" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">1A</text>
                <text x="218" y="34" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">1B</text>
                <text x="22" y="96" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">2A</text>
                <text x="218" y="96" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">2B</text>
                <text x="120" y="122" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                  COMMON-MODE CHOKE • {valueLabel || '10 mH'}
                </text>
              </>
            )}
          </g>
        );

      case 'diode-tvs':
        return (
          <g>
            <line x1="24" y1="68" x2="92" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="144" y1="68" x2="216" y2="68" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            <polygon points="92,46 92,90 142,68" fill="rgba(56,189,248,0.14)" stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" />
            {/* Sharp TVS Double-Wing Avalanche Clamp Bar */}
            <polyline points="132,42 144,47 144,89 156,94" fill="none" stroke="#f59e0b" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="138" y1="53" x2="150" y2="53" stroke="#f59e0b" strokeWidth="1.8" />
            <circle cx="24" cy="68" r="3.6" fill="#ef4444" />
            <circle cx="216" cy="68" r="3.6" fill={accent} />
            {!compact && (
              <>
                <text x="24" y="54" textAnchor="middle" fill="#ef4444" fontSize="11" fontWeight="700" direction="ltr">A (+)</text>
                <text x="216" y="54" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700" direction="ltr">K (−)</text>
                <text x="120" y="25" textAnchor="middle" fill="#f59e0b" fontSize="12.5" fontWeight="700" direction="ltr">
                  {partLabel || 'P6KE15A'} TVS
                </text>
                <text x="120" y="118" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">
                  TRANSIENT VOLTAGE SUPPRESSOR (600W)
                </text>
              </>
            )}
          </g>
        );

      case 'diode-bridge':
        return (
          <g>
            {/* Diamond 4-Diode Bridge Outline */}
            <polygon points="120,20 172,66 120,112 68,66" fill="rgba(56,189,248,0.08)" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
            {/* Inner Diode Triangles */}
            <polygon points="90,46 98,38 102,50" fill={accent} />
            <polygon points="140,38 148,46 136,50" fill={accent} />
            <polygon points="90,86 98,94 102,82" fill={accent} />
            <polygon points="140,94 148,86 136,82" fill={accent} />
            {/* AC1, AC2 Left & +, - Right */}
            <line x1="24" y1="42" x2="68" y2="66" stroke={stroke} strokeWidth="2.2" />
            <line x1="24" y1="90" x2="120" y2="112" stroke={stroke} strokeWidth="2.2" />
            <line x1="172" y1="66" x2="216" y2="42" stroke="#ef4444" strokeWidth="2.2" />
            <line x1="120" y1="20" x2="216" y2="90" stroke={accent} strokeWidth="2.2" strokeDasharray="3 2" />
            <circle cx="24" cy="42" r="3.4" fill={pinColor} />
            <circle cx="24" cy="90" r="3.4" fill={pinColor} />
            <circle cx="216" cy="42" r="3.4" fill="#ef4444" />
            <circle cx="216" cy="90" r="3.4" fill={accent} />
            {!compact && (
              <>
                <text x="120" y="70" textAnchor="middle" fill={accent} fontSize="11" fontWeight="800" direction="ltr">
                  {partLabel || 'DB107'}
                </text>
                <text x="24" y="31" textAnchor="middle" fill={pinColor} fontSize="10.5" fontWeight="700" direction="ltr">~1</text>
                <text x="24" y="108" textAnchor="middle" fill={pinColor} fontSize="10.5" fontWeight="700" direction="ltr">~2</text>
                <text x="216" y="31" textAnchor="middle" fill="#ef4444" fontSize="12" fontWeight="800" direction="ltr">+</text>
                <text x="216" y="108" textAnchor="middle" fill={accent} fontSize="12" fontWeight="800" direction="ltr">−</text>
                <text x="120" y="130" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
                  FULL-WAVE BRIDGE RECTIFIER (4-PIN)
                </text>
              </>
            )}
          </g>
        );

      case 'resistor-array-sip9':
        return (
          <g>
            <rect x="44" y="18" width="152" height="90" rx="6" fill="rgba(245,158,11,0.08)" stroke={stroke} strokeWidth="2.1" />
            <line x1="20" y1="34" x2="184" y2="34" stroke="#f59e0b" strokeWidth="2.2" />
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const x = 66 + i * 22;
              return (
                <g key={i}>
                  <circle cx={x} cy="34" r="2.2" fill="#f59e0b" />
                  <path d={`M ${x} 34 L ${x} 46 L ${x - 4} 50 L ${x + 4} 56 L ${x - 4} 62 L ${x + 4} 68 L ${x} 72 L ${x} 118`} fill="none" stroke={stroke} strokeWidth="1.7" />
                </g>
              );
            })}
            {!compact && <text x="120" y="131" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">SIP-9 • 8×10kΩ COMMON BUS (COM)</text>}
          </g>
        );

      case 'resistor-rf-50ohm':
        return (
          <g>
            <line x1="22" y1="66" x2="72" y2="66" stroke="#f59e0b" strokeWidth="2.6" />
            <rect x="72" y="48" width="96" height="36" rx="4" fill="rgba(245,158,11,0.12)" stroke={stroke} strokeWidth="2.4" />
            <text x="120" y="71" textAnchor="middle" fill="#f59e0b" fontSize="14" fontWeight="900" direction="ltr">50 Ω RF</text>
            <line x1="168" y1="66" x2="218" y2="66" stroke={stroke} strokeWidth="2.6" />
            {!compact && <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">PRECISION 50Ω RF LOAD • L_p = 0.2 nH</text>}
          </g>
        );

      case 'crystal-hc49s':
        return (
          <g>
            <line x1="26" y1="66" x2="96" y2="66" stroke={stroke} strokeWidth="2.5" />
            <line x1="96" y1="34" x2="96" y2="98" stroke={stroke} strokeWidth="3.2" />
            <rect x="108" y="28" width="24" height="76" rx="2" fill="rgba(56,189,248,0.14)" stroke={accent} strokeWidth="2.5" />
            <line x1="144" y1="34" x2="144" y2="98" stroke={stroke} strokeWidth="3.2" />
            <line x1="144" y1="66" x2="214" y2="66" stroke={stroke} strokeWidth="2.5" />
            {!compact && <text x="120" y="126" textAnchor="middle" fill={accent} fontSize="10" fontWeight="700" direction="ltr">HC-49S QUARTZ CRYSTAL • BVD (f_s / f_p)</text>}
          </g>
        );

      case 'diode-varactor':
        return (
          <g>
            <line x1="26" y1="66" x2="94" y2="66" stroke={stroke} strokeWidth="2.5" />
            <polygon points="94,40 94,92 134,66" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" />
            <line x1="138" y1="36" x2="138" y2="96" stroke="#f59e0b" strokeWidth="3.2" />
            <line x1="148" y1="36" x2="148" y2="96" stroke="#f59e0b" strokeWidth="3.2" />
            <line x1="148" y1="66" x2="214" y2="66" stroke={stroke} strokeWidth="2.5" />
            {!compact && <text x="120" y="126" textAnchor="middle" fill={accent} fontSize="10" fontWeight="700" direction="ltr">VARACTOR DIODE • C_j(V_R) VCO TUNING</text>}
          </g>
        );

      case 'cap-trimmer':
        return (
          <g>
            <line x1="26" y1="66" x2="108" y2="66" stroke={stroke} strokeWidth="2.5" />
            <line x1="108" y1="34" x2="108" y2="98" stroke={stroke} strokeWidth="3.2" />
            <line x1="132" y1="34" x2="132" y2="98" stroke={stroke} strokeWidth="3.2" />
            <line x1="132" y1="66" x2="214" y2="66" stroke={stroke} strokeWidth="2.5" />
            <line x1="86" y1="100" x2="152" y2="34" stroke="#f59e0b" strokeWidth="2.5" />
            <line x1="144" y1="26" x2="160" y2="42" stroke="#f59e0b" strokeWidth="3.2" />
            {!compact && <text x="120" y="126" textAnchor="middle" fill={accent} fontSize="10" fontWeight="700" direction="ltr">RF TRIMMER CAP • 5–50 pF LIVE</text>}
          </g>
        );

      case 'scr-thyristor':
        return (
          <g>
            <line x1="120" y1="14" x2="120" y2="42" stroke={stroke} strokeWidth="2.5" />
            <polygon points="94,42 146,42 120,84" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" />
            <line x1="92" y1="84" x2="148" y2="84" stroke={stroke} strokeWidth="3.2" />
            <line x1="120" y1="84" x2="120" y2="114" stroke={stroke} strokeWidth="2.5" />
            <polyline points="56,102 88,102 106,84" fill="none" stroke="#f59e0b" strokeWidth="2.5" />
            {!compact && <text x="120" y="131" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">BT151 SCR THYRISTOR • A / K / G LATCH</text>}
          </g>
        );

      case 'triac-power':
        return (
          <g>
            <line x1="120" y1="14" x2="120" y2="38" stroke={stroke} strokeWidth="2.5" />
            <line x1="86" y1="38" x2="154" y2="38" stroke={stroke} strokeWidth="2.6" />
            <line x1="86" y1="86" x2="154" y2="86" stroke={stroke} strokeWidth="2.6" />
            <polygon points="90,38 122,38 106,86" fill="none" stroke={stroke} strokeWidth="2.3" />
            <polygon points="118,86 150,86 134,38" fill="none" stroke={stroke} strokeWidth="2.3" />
            <line x1="120" y1="86" x2="120" y2="114" stroke={stroke} strokeWidth="2.5" />
            <polyline points="56,104 82,104 98,86" fill="none" stroke="#f59e0b" strokeWidth="2.5" />
            {!compact && <text x="120" y="131" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">BTA16 TRIAC • BIDIRECTIONAL AC</text>}
          </g>
        );

      case 'igbt-power':
        return (
          <g>
            <circle cx="128" cy="64" r="38" fill="none" stroke={muted} strokeWidth="1.6" opacity="0.5" />
            <line x1="48" y1="64" x2="104" y2="64" stroke="#f59e0b" strokeWidth="2.5" />
            <line x1="104" y1="40" x2="104" y2="88" stroke="#f59e0b" strokeWidth="3.0" />
            <line x1="114" y1="36" x2="114" y2="92" stroke={stroke} strokeWidth="3.0" />
            <line x1="114" y1="52" x2="150" y2="28" stroke={stroke} strokeWidth="2.5" />
            <line x1="150" y1="14" x2="150" y2="28" stroke={stroke} strokeWidth="2.5" />
            <line x1="114" y1="76" x2="150" y2="100" stroke={stroke} strokeWidth="2.5" />
            <line x1="150" y1="100" x2="150" y2="114" stroke={stroke} strokeWidth="2.5" />
            <polygon points="134,90 148,99 140,83" fill={stroke} />
            {!compact && <text x="120" y="131" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">IRG4BC20U IGBT • 600V / 13A</text>}
          </g>
        );

      case 'diode-tl431':
        return (
          <g>
            <line x1="120" y1="14" x2="120" y2="42" stroke={stroke} strokeWidth="2.5" />
            <polygon points="94,84 146,84 120,42" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" />
            <polyline points="88,48 94,42 146,42 152,36" fill="none" stroke={stroke} strokeWidth="2.8" />
            <line x1="120" y1="84" x2="120" y2="114" stroke={stroke} strokeWidth="2.5" />
            <line x1="56" y1="64" x2="106" y2="64" stroke="#f59e0b" strokeWidth="2.5" />
            {!compact && <text x="120" y="131" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">TL431 SHUNT REF • 2.5V–36V (±0.5%)</text>}
          </g>
        );

      case 'pot-trimpot':
        return (
          <g>
            <line x1="26" y1="70" x2="68" y2="70" stroke={stroke} strokeWidth="2.4" />
            <path d="M 68 70 L 76 56 L 90 84 L 104 56 L 118 84 L 132 56 L 146 84 L 160 56 L 172 70" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinejoin="round" />
            <line x1="172" y1="70" x2="214" y2="70" stroke={stroke} strokeWidth="2.4" />
            <line x1="120" y1="22" x2="120" y2="54" stroke="#f59e0b" strokeWidth="2.5" />
            <polygon points="113,44 127,44 120,56" fill="#f59e0b" />
            {!compact && <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">3296W 25-TURN PRECISION TRIMPOT</text>}
          </g>
        );

      case 'ic-74hc595':
      case 'ic-74hc151':
      case 'ic-74hc244':
      case 'ic-l293d':
      case 'ic-sa612': {
        const title =
          symbolId === 'ic-74hc595'
            ? '74HC595 SIPO'
            : symbolId === 'ic-74hc151'
              ? '74HC151 8:1'
              : symbolId === 'ic-74hc244'
                ? '74HC244 3-ST'
                : symbolId === 'ic-l293d'
                  ? 'L293D H-BRG'
                  : 'SA612A MIXER';
        return (
          <g>
            <rect x="52" y="18" width="136" height="90" rx="6" fill="rgba(56,189,248,0.08)" stroke={stroke} strokeWidth="2.2" />
            {[36, 54, 72, 90].map((y) => (
              <g key={y}>
                <line x1="20" y1={y} x2="52" y2={y} stroke={stroke} strokeWidth="2" />
                <line x1="188" y1={y} x2="220" y2={y} stroke={stroke} strokeWidth="2" />
              </g>
            ))}
            <text x="120" y="68" textAnchor="middle" fill={accent} fontSize="13" fontWeight="900" direction="ltr">{title}</text>
            {!compact && <text x="120" y="128" textAnchor="middle" fill={muted} fontSize="9" direction="ltr">{partLabel || title}</text>}
          </g>
        );
      }

      case 'blackbox-ic':
        return (
          <g>
            <rect x="52" y="16" width="136" height="94" rx="6" fill="rgba(20,24,33,0.88)" stroke={accent} strokeWidth="2.2" />
            <rect x="53" y="17" width="134" height="18" rx="4.5" fill="rgba(99,102,241,0.28)" />
            <path d="M 111 16 A 9 9 0 0 0 129 16" fill="none" stroke={accent} strokeWidth="1.6" />
            <text x="120" y="29.5" textAnchor="middle" fill="#f8fafc" fontSize="9.2" fontWeight="800" direction="ltr">
              BLACK BOX IC
            </text>
            <text x="120" y="67" textAnchor="middle" fill={accent} fontSize="13" fontWeight="900" direction="ltr">
              {partLabel || valueLabel || 'BBX-IC'}
            </text>
            <text x="120" y="84" textAnchor="middle" fill={muted} fontSize="8.2" fontWeight="700" direction="ltr">
              CUSTOM DIP MODULE
            </text>
            {[38, 56, 74, 92].map((y, idx) => (
              <g key={y}>
                <line x1="20" y1={y} x2="52" y2={y} stroke={stroke} strokeWidth="1.9" />
                <circle cx="20" cy={y} r="2.7" fill={idx === 0 ? '#ef4444' : pinColor} />
                <line x1="188" y1={y} x2="220" y2={y} stroke={stroke} strokeWidth="1.9" />
                <circle cx="220" cy={y} r="2.7" fill={idx === 3 ? muted : accent} />
              </g>
            ))}
            {!compact && (
              <text x="120" y="126" textAnchor="middle" fill={muted} fontSize="9" direction="ltr">
                IEEE BLACK-BOX BLOCK • PIN-ACCURATE
              </text>
            )}
          </g>
        );

      case 'opto-pc817':
      case 'opto-moc3021':
      case 'relay-ssr':
        return (
          <g>
            <rect x="48" y="18" width="144" height="88" rx="6" fill="rgba(56,189,248,0.06)" stroke={stroke} strokeWidth="2.1" />
            <line x1="20" y1="42" x2="76" y2="42" stroke={stroke} strokeWidth="2.2" />
            <line x1="20" y1="84" x2="76" y2="84" stroke={stroke} strokeWidth="2.2" />
            <line x1="76" y1="42" x2="76" y2="84" stroke={stroke} strokeWidth="1.8" />
            <polygon points="65,54 87,54 76,72" fill={accent} stroke={stroke} strokeWidth="1.8" />
            <line x1="65" y1="72" x2="87" y2="72" stroke={stroke} strokeWidth="2.2" />
            <line x1="100" y1="54" x2="128" y2="54" stroke="#facc15" strokeWidth="2.2" />
            <line x1="100" y1="68" x2="128" y2="68" stroke="#facc15" strokeWidth="2.2" />
            <line x1="158" y1="42" x2="220" y2="42" stroke={stroke} strokeWidth="2.2" />
            <line x1="158" y1="84" x2="220" y2="84" stroke={stroke} strokeWidth="2.2" />
            <line x1="158" y1="42" x2="158" y2="84" stroke={stroke} strokeWidth="2.2" strokeDasharray={symbolId === 'opto-pc817' ? undefined : '5 4'} />
            {!compact && <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">{partLabel || symbolId.toUpperCase()} • OPTICAL ISOLATION</text>}
          </g>
        );

      case 'diode-diac':
        return (
          <g>
            <line x1="26" y1="64" x2="92" y2="64" stroke={stroke} strokeWidth="2.5" />
            <line x1="148" y1="64" x2="214" y2="64" stroke={stroke} strokeWidth="2.5" />
            <line x1="92" y1="36" x2="92" y2="92" stroke={stroke} strokeWidth="2.8" />
            <line x1="148" y1="36" x2="148" y2="92" stroke={stroke} strokeWidth="2.8" />
            <polygon points="92,40 92,66 148,53" fill="none" stroke={stroke} strokeWidth="2.3" />
            <polygon points="148,62 148,88 92,75" fill="none" stroke={stroke} strokeWidth="2.3" />
            {!compact && <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">DB3 BIDIRECTIONAL DIAC • ±32V</text>}
          </g>
        );

      case 'photodiode':
      case 'phototransistor':
        return (
          <g>
            <line x1="30" y1="68" x2="94" y2="68" stroke={stroke} strokeWidth="2.5" />
            <line x1="146" y1="68" x2="210" y2="68" stroke={stroke} strokeWidth="2.5" />
            <polygon points="94,46 94,90 144,68" fill="none" stroke={stroke} strokeWidth="2.5" />
            <line x1="144" y1="46" x2="144" y2="90" stroke={stroke} strokeWidth="2.8" />
            <line x1="92" y1="20" x2="112" y2="40" stroke="#facc15" strokeWidth="2.2" />
            <line x1="118" y1="20" x2="138" y2="40" stroke="#facc15" strokeWidth="2.2" />
            {!compact && <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">{symbolId === 'photodiode' ? 'BPW34 PIN PHOTODIODE' : '5mm IR PHOTOTRANSISTOR'}</text>}
          </g>
        );

      case 'jfet-nch':
        return (
          <g>
            <circle cx="126" cy="64" r="38" fill="none" stroke={muted} strokeWidth="1.5" opacity="0.55" />
            <line x1="40" y1="64" x2="108" y2="64" stroke={accent} strokeWidth="2.5" />
            <polygon points="94,57 108,64 94,71" fill={accent} />
            <line x1="110" y1="36" x2="110" y2="92" stroke={stroke} strokeWidth="3.2" />
            <polyline points="110,44 152,44 152,14" fill="none" stroke={stroke} strokeWidth="2.5" />
            <polyline points="110,84 152,84 152,114" fill="none" stroke={stroke} strokeWidth="2.5" />
            {!compact && <text x="120" y="131" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">2N5457 N-CH DEPLETION JFET</text>}
          </g>
        );

      case 'varistor-mov':
      case 'fuse-ptc':
        return (
          <g>
            <line x1="26" y1="64" x2="78" y2="64" stroke={stroke} strokeWidth="2.5" />
            <line x1="162" y1="64" x2="214" y2="64" stroke={stroke} strokeWidth="2.5" />
            <rect x="78" y="44" width="84" height="40" rx="4" fill="rgba(56,189,248,0.08)" stroke={stroke} strokeWidth="2.4" />
            <polyline points="86,96 102,96 138,32 154,32" fill="none" stroke={accent} strokeWidth="2.6" />
            {!compact && <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">{symbolId === 'varistor-mov' ? 'MOV 14D471K SURGE VARISTOR' : 'RXEF050 RESETTABLE PTC POLYFUSE'}</text>}
          </g>
        );

      case 'speaker-8ohm':
        return (
          <g>
            <line x1="36" y1="48" x2="88" y2="48" stroke={stroke} strokeWidth="2.5" />
            <line x1="36" y1="80" x2="88" y2="80" stroke={stroke} strokeWidth="2.5" />
            <rect x="88" y="42" width="28" height="44" fill="rgba(56,189,248,0.08)" stroke={stroke} strokeWidth="2.4" />
            <polygon points="116,42 164,18 164,110 116,86" fill="none" stroke={accent} strokeWidth="2.4" strokeLinejoin="round" />
            {!compact && <text x="120" y="128" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">8Ω 0.5W DYNAMIC SPEAKER</text>}
          </g>
        );

      case 'piezo-disc':
        return (
          <g>
            <line x1="30" y1="64" x2="94" y2="64" stroke={stroke} strokeWidth="2.5" />
            <line x1="146" y1="64" x2="210" y2="64" stroke={stroke} strokeWidth="2.5" />
            <line x1="94" y1="36" x2="94" y2="92" stroke={stroke} strokeWidth="3.0" />
            <line x1="146" y1="36" x2="146" y2="92" stroke={stroke} strokeWidth="3.0" />
            <rect x="104" y="40" width="32" height="48" fill="rgba(250,204,21,0.12)" stroke="#facc15" strokeWidth="2.3" />
            {!compact && <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">27mm PASSIVE PIEZO TRANSDUCER</text>}
          </g>
        );

      case 'mic-electret':
        return (
          <g>
            <circle cx="106" cy="64" r="30" fill="rgba(56,189,248,0.08)" stroke={stroke} strokeWidth="2.4" />
            <line x1="74" y1="34" x2="74" y2="94" stroke={accent} strokeWidth="4.0" />
            <line x1="134" y1="50" x2="206" y2="50" stroke={stroke} strokeWidth="2.4" />
            <line x1="134" y1="78" x2="206" y2="78" stroke={stroke} strokeWidth="2.4" />
            {!compact && <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">CZN-15E ELECTRET MICROPHONE</text>}
          </g>
        );

      case 'switch-reed':
        return (
          <g>
            <ellipse cx="120" cy="64" rx="56" ry="20" fill="rgba(56,189,248,0.06)" stroke={muted} strokeWidth="2.0" />
            <line x1="26" y1="64" x2="98" y2="64" stroke={stroke} strokeWidth="2.6" />
            <line x1="142" y1="64" x2="214" y2="64" stroke={stroke} strokeWidth="2.6" />
            <line x1="98" y1="64" x2="142" y2="50" stroke={accent} strokeWidth="2.8" />
            {!compact && <text x="120" y="122" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">GLASS MAGNETIC REED SWITCH</text>}
          </g>
        );

      case 'solar-cell':
        return (
          <g>
            <circle cx="116" cy="64" r="34" fill="rgba(30,58,138,0.22)" stroke={stroke} strokeWidth="2.4" />
            <line x1="98" y1="54" x2="134" y2="54" stroke={accent} strokeWidth="3.5" />
            <line x1="106" y1="74" x2="126" y2="74" stroke={stroke} strokeWidth="2.5" />
            <line x1="148" y1="48" x2="208" y2="48" stroke={stroke} strokeWidth="2.4" />
            <line x1="148" y1="80" x2="208" y2="80" stroke={stroke} strokeWidth="2.4" />
            <line x1="50" y1="28" x2="78" y2="46" stroke="#facc15" strokeWidth="2.4" />
            <line x1="50" y1="48" x2="78" y2="66" stroke="#facc15" strokeWidth="2.4" />
            {!compact && <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">5V PHOTOVOLTAIC SOLAR CELL</text>}
          </g>
        );

      case 'peltier-tec':
      case 'reg-lm7912':
      case 'reg-lm2596':
      case 'ic-lm3914':
      case 'rotary-encoder':
      case 'led-bargraph-10':
      case 'sensor-lm35':
      case 'sensor-hall':
      case 'relay-spdt-5p':
      case 'terminal-2p':
      case 'conn-sma-rf': {
        const label = partLabel || symbolId.toUpperCase();
        return (
          <g>
            <rect x="52" y="20" width="136" height="86" rx="6" fill="rgba(56,189,248,0.08)" stroke={stroke} strokeWidth="2.2" />
            {[38, 62, 86].map((y) => (
              <g key={y}>
                <line x1="20" y1={y} x2="52" y2={y} stroke={stroke} strokeWidth="2" />
                <line x1="188" y1={y} x2="220" y2={y} stroke={stroke} strokeWidth="2" />
              </g>
            ))}
            <text x="120" y="68" textAnchor="middle" fill={accent} fontSize="12.5" fontWeight="900" direction="ltr">{label}</text>
            {!compact && <text x="120" y="126" textAnchor="middle" fill={muted} fontSize="9" direction="ltr">{valueLabel || label}</text>}
          </g>
        );
      }

      case 'antenna-monopole':
        return (
          <g>
            <line x1="34" y1="84" x2="120" y2="84" stroke={stroke} strokeWidth="2.5" />
            <line x1="120" y1="84" x2="120" y2="20" stroke={accent} strokeWidth="3.0" />
            <polyline points="84,22 120,56 156,22" fill="none" stroke={accent} strokeWidth="2.8" strokeLinejoin="round" />
            <line x1="120" y1="92" x2="120" y2="112" stroke={muted} strokeWidth="2.0" strokeDasharray="4 3" />
            {!compact && <text x="120" y="128" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">{partLabel || 'RF MONOPOLE ANTENNA'} • 50Ω</text>}
          </g>
        );

      case 'antenna-dipole':
        return (
          <g>
            <line x1="34" y1="50" x2="108" y2="50" stroke={stroke} strokeWidth="2.4" />
            <line x1="34" y1="78" x2="108" y2="78" stroke={stroke} strokeWidth="2.4" />
            <polyline points="108,50 132,50 132,16" fill="none" stroke={accent} strokeWidth="3.0" />
            <polyline points="108,78 132,78 132,112" fill="none" stroke={accent} strokeWidth="3.0" />
            {!compact && <text x="120" y="128" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">λ/2 BALANCED DIPOLE • 73Ω</text>}
          </g>
        );

      case 'antenna-loop':
        return (
          <g>
            <line x1="34" y1="36" x2="86" y2="36" stroke={stroke} strokeWidth="2.4" />
            <line x1="34" y1="92" x2="86" y2="92" stroke={stroke} strokeWidth="2.4" />
            <path d="M 86 36 C 110 36 110 55 86 55 C 110 55 110 73 86 73 C 110 73 110 92 86 92" fill="none" stroke={accent} strokeWidth="2.8" />
            <line x1="100" y1="64" x2="206" y2="64" stroke={stroke} strokeWidth="2.4" />
            <line x1="124" y1="24" x2="124" y2="104" stroke={stroke} strokeWidth="3.0" />
            <line x1="134" y1="24" x2="134" y2="104" stroke={stroke} strokeWidth="3.0" />
            {!compact && <text x="120" y="126" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">AM FERRITE LOOPSTICK • 240µH</text>}
          </g>
        );

      case 'antenna-patch':
        return (
          <g>
            <line x1="28" y1="64" x2="78" y2="64" stroke={stroke} strokeWidth="2.4" />
            <rect x="78" y="24" width="84" height="80" rx="6" fill="rgba(56,189,248,0.1)" stroke={accent} strokeWidth="2.6" />
            <rect x="92" y="38" width="56" height="52" rx="3" fill="none" stroke={accent} strokeWidth="1.8" strokeDasharray="5 3" />
            <text x="120" y="68" textAnchor="middle" fill={accent} fontSize="11" fontWeight="900" direction="ltr">2.4 GHz</text>
            {!compact && <text x="120" y="126" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">2.4GHz CERAMIC PATCH • 5 dBi</text>}
          </g>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 240 136"
      direction="ltr"
      className={`eng-ltr ${className}`}
      style={{
        width: '100%',
        height: '100%',
        maxHeight: compact ? '28px' : '155px',
        display: 'block',
        direction: 'ltr',
        unicodeBidi: 'isolate',
      }}
      aria-label={partLabel || symbolId}
    >
      {renderInner()}
    </svg>
  );
};
