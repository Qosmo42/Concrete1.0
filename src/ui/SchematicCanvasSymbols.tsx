/**
 * CircuitLoft — Phase 13 Crisp Proteus/PSpice 80px IEEE/IEC 2D Schematic Canvas Symbols
 *
 * Crisp Proteus/PSpice-proportioned vector symbols aligned pixel-for-pixel with
 * `src/core/schematic/pinDefinitions.ts` (`80px` 2-pin grid, slim `1.65–1.85px`
 * strokes, uniform tiny pin terminal dots — filled emerald when connected,
 * hollow muted when open — magnetic crosshair snap on active hover/wiring,
 * and sleek single-line `9.5px` inline labels like `R₁ = 1 kΩ`).
 */

import React from 'react';
import { BLACKBOX_ACCENT_HEX, getBlackBoxDefinition } from '../core/blackbox';
import { getCatalogDevice } from '../core/catalog';
import { SEVEN_SEG_COLOR_HEX, type SevenSegColorId } from '../core/contracts';
import {
  computeSmartLabelPlacement,
  getSchematicSymbolDef,
  makeSchematicPinKey,
  resolveSchematicSymbolKind,
  type SchematicPinSpec,
  type SchematicSymbolDefinition,
  type SchematicSymbolKind,
  type SchematicSymbolNode,
  type SmartLabelPlacement,
} from '../core/schematic';

export interface SchematicThemePalette {
  ink: string;
  inkMuted: string;
  fill: string;
  blockFill: string;
  blockHeader: string;
  accent: string;
  positive: string;
  negative: string;
  amber: string;
  emerald: string;
  pinFill: string;
  selectedGlow: string;
}

export const SCHEMATIC_PALETTES: Record<'dark' | 'light', SchematicThemePalette> = {
  dark: {
    ink: '#e2ecf8',
    inkMuted: '#8ca3bc',
    fill: '#0d1626',
    blockFill: '#111d30',
    blockHeader: '#182942',
    accent: '#38bdf8',
    positive: '#f87171',
    negative: '#94a3b8',
    amber: '#fbbf24',
    emerald: '#34d399',
    pinFill: '#0b1320',
    selectedGlow: '#38bdf8',
  },
  light: {
    ink: '#182230',
    inkMuted: '#4a5a6f',
    fill: '#faf6ec',
    blockFill: '#fffdf7',
    blockHeader: '#efe9d8',
    accent: '#0284c7',
    positive: '#b91c1c',
    negative: '#475569',
    amber: '#b45309',
    emerald: '#059669',
    pinFill: '#faf6ec',
    selectedGlow: '#0284c7',
  },
};

const LED_HEX: Record<string, string> = {
  red: '#ef4444',
  green: '#22c55e',
  blue: '#3b82f6',
  yellow: '#facc15',
  white: '#e2e8f0',
};

const MONO: React.CSSProperties = {
  fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace",
  direction: 'ltr',
  unicodeBidi: 'isolate',
};

/** Format designators like `R1`, `C2`, `D1`, `V1`, `Q1`, `U1`, `RV1`, `V_out` with SVG tspan subscripts */
export function formatSchematicDesignator(text: string): React.ReactNode {
  if (!text) return text;
  const underscore = text.match(/^([A-Za-z]+)_(?:\{([^}]+)\}|([A-Za-z0-9]+))$/);
  if (underscore) {
    return (
      <>
        {underscore[1]}
        <tspan baselineShift="sub" fontSize="0.72em">
          {underscore[2] ?? underscore[3]}
        </tspan>
      </>
    );
  }
  const desig = text.match(/^([A-Za-z]{1,4})(\d+)$/);
  if (desig && desig[1].toUpperCase() !== 'CH' && desig[1].toUpperCase() !== 'GND') {
    return (
      <>
        {desig[1]}
        <tspan baselineShift="sub" fontSize="0.72em">
          {desig[2]}
        </tspan>
      </>
    );
  }
  return text;
}

function pinLabelColor(pin: SchematicPinSpec, pal: SchematicThemePalette): string {
  if (pin.polarity === 'positive') return pal.positive;
  if (pin.polarity === 'negative') return pal.negative;
  return pal.inkMuted;
}

function renderIotOrIcBlock(
  kind: SchematicSymbolKind,
  def: SchematicSymbolDefinition,
  pal: SchematicThemePalette,
  designator: string,
  sevenSegColor?: SevenSegColorId,
  catalogId?: string,
  value?: string
): React.ReactNode {
  const bx = -(def.halfW - 16);
  const by = -(def.halfH - 6);
  const bw = (def.halfW - 16) * 2;
  const bh = (def.halfH - 6) * 2;
  const segHex = SEVEN_SEG_COLOR_HEX[sevenSegColor ?? 'red'] ?? '#ef4444';

  if (kind === 'blackbox-ic') {
    const bbxDef = catalogId ? getBlackBoxDefinition(catalogId) : undefined;
    const accent = bbxDef ? BLACKBOX_ACCENT_HEX[bbxDef.accent] : pal.accent;
    const title = bbxDef?.partCode ?? (designator || 'BBX-IC');
    const sub = bbxDef ? bbxDef.packageKind.toUpperCase() : 'BLACK BOX';
    return (
      <g>
        {/* Obsidian Black-Box Body with Colored Accent Header & Pin-1 Notch */}
        <rect
          x={bx}
          y={by}
          width={bw}
          height={bh}
          rx={5}
          fill="#141821"
          stroke={accent}
          strokeWidth={1.8}
        />
        <rect
          x={bx + 0.8}
          y={by + 0.8}
          width={bw - 1.6}
          height={20}
          rx={4}
          fill={accent}
          fillOpacity={0.22}
        />
        <line
          x1={bx}
          y1={by + 20.5}
          x2={bx + bw}
          y2={by + 20.5}
          stroke={accent}
          strokeWidth={1.3}
        />
        <path
          d={`M -7 ${by} A 7 7 0 0 0 7 ${by}`}
          fill="#090d14"
          stroke={accent}
          strokeWidth={1.2}
        />
        <text
          x={0}
          y={by + 14}
          textAnchor="middle"
          fontSize="8.8"
          fontWeight="900"
          fill="#f8fafc"
          style={MONO}
        >
          {title}
        </text>
        <text
          x={0}
          y={by + bh - 6}
          textAnchor="middle"
          fontSize="6.8"
          fontWeight="700"
          fill={accent}
          style={MONO}
        >
          BBX · {sub}
        </text>

        {def.pins.map((p) => {
          const isLeft = p.side === 'left';
          const isRight = p.side === 'right';
          const edgeX = isLeft ? bx : isRight ? bx + bw : p.x;
          const edgeY = p.side === 'top' ? by : p.side === 'bottom' ? by + bh : p.y;
          const lblX = isLeft ? bx + 5 : isRight ? bx + bw - 5 : p.x;
          const anchor = isLeft ? 'start' : isRight ? 'end' : 'middle';
          const compactFont = def.pins.length > 14 ? 6.6 : 7.3;
          const pColor =
            p.polarity === 'positive'
              ? '#f87171'
              : p.polarity === 'negative'
                ? '#94a3b8'
                : '#cbd5e1';
          return (
            <g key={p.pinId}>
              <line x1={p.x} y1={p.y} x2={edgeX} y2={edgeY} stroke={pal.ink} strokeWidth={1.55} />
              <text
                x={lblX}
                y={p.y + 2.5}
                textAnchor={anchor}
                fontSize={compactFont}
                fontWeight="700"
                fill={pColor}
                style={MONO}
              >
                {p.label}
              </text>
            </g>
          );
        })}
      </g>
    );
  }

  const genericDev = kind === 'generic-ic' && catalogId ? getCatalogDevice(catalogId) : undefined;
  const genericPartNumber = (genericDev?.partNumber || value || '').trim();
  const genericSubLabel =
    genericPartNumber && designator && designator !== genericPartNumber
      ? designator
      : genericDev?.pins?.length
        ? `DIP-${genericDev.pins.length}`
        : 'IC';

  const titleByKind: Partial<Record<SchematicSymbolKind, { title: string; sub: string; accent: string }>> = {
    'arduino-uno': { title: 'ARDUINO', sub: 'UNO R3', accent: '#0ea5e9' },
    'esp32-devkit': { title: 'ESP32', sub: 'DevKit V1', accent: '#6366f1' },
    hcsr04: { title: 'HC-SR04', sub: '40 kHz', accent: '#38bdf8' },
    dht22: { title: 'DHT22', sub: '°C / %RH', accent: '#10b981' },
    pir: { title: 'HC-SR501', sub: 'PIR', accent: '#f59e0b' },
    'soil-moisture': { title: 'YL-69', sub: 'Moisture', accent: '#d97706' },
    'rfid-rc522': { title: 'RC522', sub: '13.56 MHz', accent: '#0ea5e9' },
    'lcd-16x4': { title: 'LCD 16×4', sub: 'HD44780', accent: '#22c55e' },
    'oled-096': { title: 'OLED 0.96"', sub: 'SSD1306', accent: '#38bdf8' },
    'servo-sg90': { title: 'SG90', sub: 'PWM Servo', accent: '#3b82f6' },
    'relay-1ch': { title: 'RELAY 5V', sub: 'SPDT 10A', accent: '#10b981' },
    'buzzer-5v': { title: 'BUZZER', sub: '5V Piezo', accent: '#ef4444' },
    ne555: { title: 'NE555', sub: 'TIMER IC', accent: '#f59e0b' },
    'ic-74hc74': { title: '74HC74', sub: 'DUAL D-FF', accent: '#a78bfa' },
    'ic-74hc90': { title: '74HC90', sub: 'BCD ÷10', accent: '#a78bfa' },
    'ic-cd4511': { title: 'CD4511', sub: 'BCD→7SEG', accent: '#c084fc' },
    'ic-cd4026': { title: 'CD4026', sub: 'CNT+7SEG', accent: '#c084fc' },
    'display-7seg': { title: '5161AS', sub: '7-SEG CC', accent: segHex },
    'display-7seg-bcd4': { title: 'BCD4-7SEG', sub: 'HEX A..D', accent: segHex },
    'switch-dip4': { title: 'DIP-4', sub: '4-BIT SW', accent: '#38bdf8' },
    'generic-ic': {
      title: genericPartNumber || designator || 'IC',
      sub: genericSubLabel,
      accent: pal.accent,
    },
  };
  const meta = titleByKind[kind] ?? { title: designator || 'IC', sub: '', accent: pal.accent };

  if (kind === 'relay-1ch') {
    return (
      <g>
        <rect x={bx} y={by} width={bw} height={bh} rx={4} fill={pal.blockFill} stroke={pal.ink} strokeWidth={1.65} />
        <rect x={bx} y={by} width={bw} height={17} rx={3.5} fill={pal.blockHeader} />
        <text x={0} y={by + 11.8} textAnchor="middle" fontSize="8.4" fontWeight="800" fill={meta.accent} style={MONO}>
          {meta.title}
        </text>
        <rect x={-36} y={-13} width={20} height={30} rx={2} fill={pal.fill} stroke={pal.amber} strokeWidth={1.5} />
        <line x1={-36} y1={17} x2={-16} y2={-13} stroke={pal.amber} strokeWidth={1.2} />
        <line x1={-11} y1={2} x2={11} y2={2} stroke={pal.inkMuted} strokeWidth={1.3} strokeDasharray="3 3" />
        <circle cx={36} cy={-30} r={2.2} fill={pal.emerald} />
        <circle cx={36} cy={0} r={2.4} fill={pal.ink} />
        <circle cx={36} cy={30} r={2.2} fill={pal.inkMuted} />
        <line x1={36} y1={0} x2={21} y2={-24} stroke={pal.emerald} strokeWidth={1.65} strokeLinecap="round" />
        {def.pins.map((p) => {
          const edgeX = p.side === 'left' ? bx : bx + bw;
          const lblX = p.side === 'left' ? bx + 4 : bx + bw - 4;
          const anchor = p.side === 'left' ? 'start' : 'end';
          return (
            <g key={p.pinId}>
              <line x1={p.x} y1={p.y} x2={edgeX} y2={p.y} stroke={pal.ink} strokeWidth={1.55} />
              <text x={lblX} y={p.y + 2.8} textAnchor={anchor} fontSize="7.5" fontWeight="700" fill={pinLabelColor(p, pal)} style={MONO}>
                {p.label}
              </text>
            </g>
          );
        })}
      </g>
    );
  }

  return (
    <g>
      <rect x={bx} y={by} width={bw} height={bh} rx={4} fill={pal.blockFill} stroke={pal.ink} strokeWidth={1.65} />
      <rect x={bx} y={by} width={bw} height={18} rx={3.5} fill={pal.blockHeader} />
      <line x1={bx} y1={by + 18} x2={bx + bw} y2={by + 18} stroke={meta.accent} strokeWidth={1.2} opacity={0.75} />

      <text x={0} y={by + 12.4} textAnchor="middle" fontSize="8.8" fontWeight="800" fill={meta.accent} style={MONO}>
        {meta.title}
      </text>

      {kind === 'hcsr04' && (
        <g transform="translate(16, 4)">
          <circle cx={0} cy={-15} r={10} fill={pal.fill} stroke={pal.accent} strokeWidth={1.4} />
          <circle cx={0} cy={-15} r={4.5} fill="none" stroke={pal.inkMuted} strokeWidth={1} />
          <circle cx={0} cy={15} r={10} fill={pal.fill} stroke={pal.accent} strokeWidth={1.4} />
          <circle cx={0} cy={15} r={4.5} fill="none" stroke={pal.inkMuted} strokeWidth={1} />
          <path d="M 15 -11 Q 21 0 15 11 M 20 -16 Q 28 0 20 16" fill="none" stroke={pal.accent} strokeWidth={1.3} opacity={0.85} />
        </g>
      )}
      {kind === 'oled-096' && (
        <g transform="translate(14, 5)">
          <rect x={-24} y={-22} width={48} height={34} rx={3} fill="#07111e" stroke={pal.accent} strokeWidth={1.3} />
          <line x1={-18} y1={-14} x2={14} y2={-14} stroke="#facc15" strokeWidth={1.8} strokeLinecap="round" />
          <line x1={-18} y1={-3} x2={16} y2={-3} stroke="#38bdf8" strokeWidth={2} strokeLinecap="round" />
          <line x1={-18} y1={5} x2={6} y2={5} stroke="#93c5fd" strokeWidth={1.4} strokeLinecap="round" />
        </g>
      )}
      {kind === 'lcd-16x4' && (
        <g transform="translate(0, 6)">
          <rect x={-34} y={-26} width={68} height={40} rx={3} fill="rgba(34, 197, 94, 0.16)" stroke={pal.emerald} strokeWidth={1.3} />
          <text x={0} y={-9} textAnchor="middle" fontSize="7.8" fontWeight="800" fill={pal.emerald} style={MONO}>16×4</text>
          <text x={0} y={4} textAnchor="middle" fontSize="7" fontWeight="700" fill={pal.inkMuted} style={MONO}>5×8 MATRIX</text>
        </g>
      )}
      {kind === 'servo-sg90' && (
        <g transform="translate(14, 7)">
          <circle cx={0} cy={0} r={12} fill={pal.fill} stroke={pal.accent} strokeWidth={1.5} />
          <text x={0} y={3.8} textAnchor="middle" fontSize="10" fontWeight="800" fill={pal.ink} style={MONO}>M</text>
        </g>
      )}
      {kind === 'buzzer-5v' && (
        <g transform="translate(14, 7)">
          <polygon points="-7,-5 -1,-5 5,-10 5,10 -1,5 -7,5" fill={pal.fill} stroke={pal.positive} strokeWidth={1.4} strokeLinejoin="round" />
          <path d="M 9 -5 Q 13 0 9 5 M 13 -8 Q 19 0 13 8" fill="none" stroke={pal.positive} strokeWidth={1.2} />
        </g>
      )}
      {kind === 'pir' && (
        <g transform="translate(0, 9)">
          <path d="M -14 7 A 14 12 0 0 1 14 7 Z" fill="none" stroke={pal.amber} strokeWidth={1.5} />
          <circle cx={0} cy={2} r={2.2} fill={pal.amber} />
        </g>
      )}
      {kind === 'rfid-rc522' && (
        <g transform="translate(0, 9)">
          <rect x={-14} y={-11} width={28} height={22} rx={3.5} fill="none" stroke={pal.accent} strokeWidth={1.3} strokeDasharray="3 2" />
          <text x={0} y={2.8} textAnchor="middle" fontSize="7.2" fontWeight="800" fill={pal.accent} style={MONO}>NFC</text>
        </g>
      )}
      {(kind === 'arduino-uno' || kind === 'esp32-devkit') && (
        <g transform="translate(0, 5)">
          <rect x={-24} y={-22} width={48} height={44} rx={4} fill={pal.fill} stroke={meta.accent} strokeWidth={1.2} opacity={0.9} />
          <text x={0} y={-3} textAnchor="middle" fontSize="8" fontWeight="800" fill={pal.ink} style={MONO}>
            {kind === 'arduino-uno' ? 'ATmega' : 'Xtensa'}
          </text>
          <text x={0} y={9} textAnchor="middle" fontSize="7.4" fontWeight="700" fill={meta.accent} style={MONO}>
            {meta.sub}
          </text>
        </g>
      )}
      {(kind === 'display-7seg' || kind === 'display-7seg-bcd4') && (
        <g transform={kind === 'display-7seg-bcd4' ? 'translate(16, 7)' : 'translate(8, 7)'}>
          <rect
            x={kind === 'display-7seg-bcd4' ? -22 : -26}
            y={kind === 'display-7seg-bcd4' ? -30 : -36}
            width={kind === 'display-7seg-bcd4' ? 44 : 52}
            height={kind === 'display-7seg-bcd4' ? 60 : 72}
            rx={4}
            fill="#0c0f16"
            stroke="#475569"
            strokeWidth={1.3}
          />
          <g transform={kind === 'display-7seg-bcd4' ? 'scale(0.82)' : undefined}>
            {/* 7 crisp multi-color LED segments (a, b, c, d, e, f, g) + decimal point */}
            <path d="M -11 -26 L 11 -26" stroke={segHex} strokeWidth={3.2} strokeLinecap="round" opacity={0.92} />
            <path d="M 14 -22 L 14 -3" stroke={segHex} strokeWidth={3.2} strokeLinecap="round" opacity={0.92} />
            <path d="M 14 3 L 14 22" stroke={segHex} strokeWidth={3.2} strokeLinecap="round" opacity={0.92} />
            <path d="M -11 26 L 11 26" stroke={segHex} strokeWidth={3.2} strokeLinecap="round" opacity={0.92} />
            <path d="M -14 3 L -14 22" stroke={segHex} strokeWidth={3.2} strokeLinecap="round" opacity={0.92} />
            <path d="M -14 -22 L -14 -3" stroke={segHex} strokeWidth={3.2} strokeLinecap="round" opacity={0.92} />
            <path d="M -10 0 L 10 0" stroke={segHex} strokeWidth={3.2} strokeLinecap="round" opacity={0.35} />
            <circle cx={20} cy={26} r={2.2} fill={segHex} opacity={0.55} />
          </g>
        </g>
      )}
      {kind === 'switch-dip4' && (
        <g transform="translate(0, 8)">
          {[-28, -9, 10, 29].map((sy, idx) => (
            <g key={idx}>
              <rect x={-16} y={sy - 5} width={32} height={10} rx={2} fill={pal.fill} stroke={pal.inkMuted} strokeWidth={1.1} />
              <rect x={-13} y={sy - 3.5} width={11} height={7} rx={1.2} fill={pal.accent} />
            </g>
          ))}
        </g>
      )}
      {(kind === 'dht22' ||
        kind === 'soil-moisture' ||
        kind === 'ne555' ||
        kind === 'ic-74hc74' ||
        kind === 'ic-74hc90' ||
        kind === 'ic-cd4511' ||
        kind === 'ic-cd4026' ||
        kind === 'generic-ic') && (
        <text x={0} y={9} textAnchor="middle" fontSize="8" fontWeight="700" fill={pal.inkMuted} style={MONO}>
          {meta.sub}
        </text>
      )}

      {def.pins.map((p) => {
        const isLeft = p.side === 'left';
        const isRight = p.side === 'right';
        const edgeX = isLeft ? bx : isRight ? bx + bw : p.x;
        const edgeY = p.side === 'top' ? by : p.side === 'bottom' ? by + bh : p.y;
        const lblX = isLeft ? bx + 4 : isRight ? bx + bw - 4 : p.x;
        const anchor = isLeft ? 'start' : isRight ? 'end' : 'middle';
        const compactFont = def.pins.length > 12 ? 7 : 7.6;
        return (
          <g key={p.pinId}>
            <line x1={p.x} y1={p.y} x2={edgeX} y2={edgeY} stroke={pal.ink} strokeWidth={1.55} />
            <text
              x={lblX}
              y={p.y + 2.6}
              textAnchor={anchor}
              fontSize={compactFont}
              fontWeight="700"
              fill={pinLabelColor(p, pal)}
              style={MONO}
            >
              {p.label}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function renderSymbolGeometry(
  kind: SchematicSymbolKind,
  def: SchematicSymbolDefinition,
  pal: SchematicThemePalette,
  opts: {
    ledColor?: string;
    ledBrightness?: number;
    sevenSegColor?: SevenSegColorId;
    switchClosed?: boolean;
    wiperPosition?: number;
    designator?: string;
    catalogId?: string;
    value?: string;
    burned?: boolean;
  }
): React.ReactNode {
  const stroke = opts.burned ? '#ef4444' : pal.ink;

  switch (kind) {
    case 'resistor':
      return (
        <path
          d="M -20 0 L -12 0 L -10 -4.2 L -6 4.2 L -2 -4.2 L 2 4.2 L 6 -4.2 L 10 4.2 L 12 0 L 20 0"
          fill="none"
          stroke={stroke}
          strokeWidth={1.55}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );

    case 'resistor-shunt':
      return (
        <g>
          {/* Main Force Bus: F+ (-60,-20) to F- (60,-20) */}
          <path
            d="M -60 -20 L -22 -20 L -18 -27 L -11 -13 L -4 -27 L 3 -13 L 10 -27 L 17 -13 L 22 -20 L 60 -20"
            fill="none"
            stroke={stroke}
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Kelvin Sense Taps: S+ (-20,40) & S- (20,40) */}
          <path d="M -20 -20 L -20 40" fill="none" stroke={pal.accent} strokeWidth={1.55} strokeLinecap="round" />
          <path d="M 20 -20 L 20 40" fill="none" stroke={pal.accent} strokeWidth={1.55} strokeLinecap="round" />
          <circle cx={-20} cy={-20} r={2.3} fill={pal.accent} />
          <circle cx={20} cy={-20} r={2.3} fill={pal.accent} />
          <text x={-42} y={-25} fontSize="7.4" fontWeight="700" fill={pal.positive} style={MONO}>F+</text>
          <text x={32} y={-25} fontSize="7.4" fontWeight="700" fill={pal.inkMuted} style={MONO}>F−</text>
          <text x={-35} y={24} fontSize="7.4" fontWeight="700" fill={pal.accent} style={MONO}>S+</text>
          <text x={24} y={24} fontSize="7.4" fontWeight="700" fill={pal.accent} style={MONO}>S−</text>
        </g>
      );

    case 'capacitor':
      return (
        <g stroke={stroke} strokeWidth={1.55} strokeLinecap="round">
          <line x1={-20} y1={0} x2={-3} y2={0} />
          <line x1={-3} y1={-8} x2={-3} y2={8} strokeWidth={1.85} />
          <line x1={3} y1={-8} x2={3} y2={8} strokeWidth={1.85} />
          <line x1={3} y1={0} x2={20} y2={0} />
        </g>
      );

    case 'capacitor-polarized':
      return (
        <g stroke={stroke} strokeWidth={1.55} strokeLinecap="round">
          <line x1={-20} y1={0} x2={-3} y2={0} />
          <line x1={-3} y1={-8} x2={-3} y2={8} strokeWidth={1.85} />
          <path d="M 4.4 -8 Q 0.8 0 4.4 8" fill="none" strokeWidth={1.85} />
          <line x1={3} y1={0} x2={20} y2={0} />
          <text x={-9.5} y={-4.6} fontSize="7.8" fontWeight="800" fill={pal.positive} stroke="none" style={MONO}>
            +
          </text>
        </g>
      );

    case 'inductor':
      return (
        <g>
          <path
            d="M -20 0 L -12 0 A 3 4.2 0 0 1 -6 0 A 3 4.2 0 0 1 0 0 A 3 4.2 0 0 1 6 0 A 3 4.2 0 0 1 12 0 L 20 0"
            fill="none"
            stroke={stroke}
            strokeWidth={1.55}
            strokeLinecap="round"
          />
          <line x1={-11.5} y1={-6.4} x2={11.5} y2={-6.4} stroke={pal.amber} strokeWidth={1.1} strokeDasharray="2.2 1.8" />
        </g>
      );

    case 'inductor-cmc':
      return (
        <g>
          <path
            d="M -60 -20 L -20 -20 A 5 5.5 0 0 1 -10 -20 A 5 5.5 0 0 1 0 -20 A 5 5.5 0 0 1 10 -20 A 5 5.5 0 0 1 20 -20 L 60 -20"
            fill="none"
            stroke={stroke}
            strokeWidth={1.75}
            strokeLinecap="round"
          />
          <line x1={-22} y1={-2.5} x2={22} y2={-2.5} stroke={pal.amber} strokeWidth={1.65} />
          <line x1={-22} y1={2.5} x2={22} y2={2.5} stroke={pal.amber} strokeWidth={1.65} />
          <path
            d="M -60 20 L -20 20 A 5 5.5 0 0 0 -10 20 A 5 5.5 0 0 0 0 20 A 5 5.5 0 0 0 10 20 A 5 5.5 0 0 0 20 20 L 60 20"
            fill="none"
            stroke={stroke}
            strokeWidth={1.75}
            strokeLinecap="round"
          />
          <circle cx={-16} cy={-12} r={2} fill={pal.amber} />
          <circle cx={-16} cy={12} r={2} fill={pal.amber} />
        </g>
      );

    case 'diode':
    case 'zener':
    case 'schottky':
    case 'diode-tvs':
    case 'led': {
      const ledHex = LED_HEX[opts.ledColor ?? 'red'] ?? '#ef4444';
      const glow = kind === 'led' ? Math.max(0, Math.min(1, opts.ledBrightness ?? 0)) : 0;
      const isLit = glow > 0.04;
      return (
        <g data-led-lit={kind === 'led' ? (isLit ? 'true' : 'false') : undefined}>
          {kind === 'led' && isLit && (
            <g pointerEvents="none">
              <circle cx={0} cy={0} r={9 + glow * 8} fill={ledHex} opacity={0.14 + glow * 0.24} />
              <circle cx={0} cy={0} r={5.5 + glow * 4.5} fill={ledHex} opacity={0.28 + glow * 0.36} />
            </g>
          )}
          <line x1={-20} y1={0} x2={-5.5} y2={0} stroke={stroke} strokeWidth={1.55} />
          <line x1={5.5} y1={0} x2={20} y2={0} stroke={stroke} strokeWidth={1.55} />
          <polygon
            points="-5.5,-5.8 -5.5,5.8 5.5,0"
            fill={kind === 'led' ? (isLit ? ledHex : `${ledHex}33`) : pal.fill}
            stroke={kind === 'led' && isLit ? ledHex : stroke}
            strokeWidth={1.55}
            strokeLinejoin="round"
          />
          {kind === 'zener' || kind === 'diode-tvs' ? (
            <path
              d="M 3 -7.6 L 5.5 -5.8 L 5.5 5.8 L 8 7.6"
              fill="none"
              stroke={kind === 'diode-tvs' ? pal.amber : stroke}
              strokeWidth={1.75}
              strokeLinecap="round"
            />
          ) : kind === 'schottky' ? (
            <path d="M 2.8 -6.6 L 5.5 -6.6 L 5.5 6.6 L 8.2 6.6" fill="none" stroke={stroke} strokeWidth={1.7} strokeLinecap="round" />
          ) : (
            <line x1={5.5} y1={-5.8} x2={5.5} y2={5.8} stroke={stroke} strokeWidth={1.75} strokeLinecap="round" />
          )}
          {kind === 'led' && (
            <g stroke={ledHex} strokeWidth={isLit ? 1.45 : 1.15} strokeLinecap="round">
              <line x1={-1} y1={-7.2} x2={3.8} y2={-12} />
              <polyline points="1.2,-12 3.8,-12 3.8,-9.4" fill="none" />
              <line x1={3.5} y1={-5.8} x2={8.3} y2={-10.6} />
              <polyline points="5.7,-10.6 8.3,-10.6 8.3,-8" fill="none" />
            </g>
          )}
        </g>
      );
    }

    case 'diode-bridge':
      return (
        <g>
          {/* Leads: AC1 (-60,-20), AC2 (-60,20), PLUS (60,-20), MINUS (60,20) */}
          <line x1={-60} y1={-20} x2={-24} y2={-20} stroke={stroke} strokeWidth={1.75} />
          <line x1={-60} y1={20} x2={-24} y2={20} stroke={stroke} strokeWidth={1.75} />
          <line x1={24} y1={-20} x2={60} y2={-20} stroke={pal.positive} strokeWidth={1.75} />
          <line x1={24} y1={20} x2={60} y2={20} stroke={pal.accent} strokeWidth={1.75} />
          {/* Bridge Enclosure + Diamond */}
          <rect x={-24} y={-28} width={48} height={56} rx={4} fill={pal.fill} stroke={stroke} strokeWidth={1.65} />
          <polygon points="0,-20 18,0 0,20 -18,0" fill="none" stroke={pal.accent} strokeWidth={1.55} strokeLinejoin="round" />
          <text x={-17} y={-15} fontSize="8" fontWeight="800" fill={pal.inkMuted} style={MONO}>~</text>
          <text x={-17} y={22} fontSize="8" fontWeight="800" fill={pal.inkMuted} style={MONO}>~</text>
          <text x={11} y={-15} fontSize="9" fontWeight="800" fill={pal.positive} style={MONO}>+</text>
          <text x={11} y={22} fontSize="9" fontWeight="800" fill={pal.accent} style={MONO}>−</text>
        </g>
      );

    case 'fuse':
      return (
        <g>
          <line x1={-20} y1={0} x2={-10} y2={0} stroke={stroke} strokeWidth={1.55} />
          <line x1={10} y1={0} x2={20} y2={0} stroke={stroke} strokeWidth={1.55} />
          <rect x={-10} y={-4.5} width={20} height={9} rx={2} fill={pal.fill} stroke={stroke} strokeWidth={1.4} />
          <path d="M -10 0 Q -5 -4.5 0 0 T 10 0" fill="none" stroke={pal.amber} strokeWidth={1.45} />
        </g>
      );

    case 'switch': {
      const closed = Boolean(opts.switchClosed);
      return (
        <g>
          <line x1={-20} y1={0} x2={-7.5} y2={0} stroke={stroke} strokeWidth={1.55} />
          <line x1={7.5} y1={0} x2={20} y2={0} stroke={stroke} strokeWidth={1.55} />
          <circle cx={-7.5} cy={0} r={2.1} fill={pal.fill} stroke={stroke} strokeWidth={1.45} />
          <circle cx={7.5} cy={0} r={2.1} fill={pal.fill} stroke={stroke} strokeWidth={1.45} />
          <line
            x1={-5.6}
            y1={-0.6}
            x2={6.8}
            y2={closed ? -1.6 : -8}
            stroke={closed ? pal.emerald : pal.amber}
            strokeWidth={1.75}
            strokeLinecap="round"
          />
          <line x1={0} y1={closed ? -7.5 : -11} x2={0} y2={closed ? -1.5 : -4.8} stroke={pal.inkMuted} strokeWidth={1.15} strokeDasharray="1.8 1.6" />
          <line x1={-4.5} y1={closed ? -7.5 : -11} x2={4.5} y2={closed ? -7.5 : -11} stroke={pal.inkMuted} strokeWidth={1.5} strokeLinecap="round" />
        </g>
      );
    }

    case 'potentiometer': {
      const wiperOffset = Math.round(((opts.wiperPosition ?? 0.5) - 0.5) * 16);
      return (
        <g>
          <path
            d="M -20 0 L -12 0 L -10 -4.2 L -6 4.2 L -2 -4.2 L 2 4.2 L 6 -4.2 L 10 4.2 L 12 0 L 20 0"
            fill="none"
            stroke={stroke}
            strokeWidth={1.55}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d={`M 0 -20 L 0 -11 L ${wiperOffset} -11 L ${wiperOffset} -6.2`} fill="none" stroke={pal.amber} strokeWidth={1.5} />
          <polygon points={`${wiperOffset},-4.5 ${wiperOffset - 3.2},-9.2 ${wiperOffset + 3.2},-9.2`} fill={pal.amber} />
        </g>
      );
    }

    case 'bjt-npn':
    case 'bjt-pnp': {
      const isPnp = kind === 'bjt-pnp';
      return (
        <g>
          <circle cx={4} cy={0} r={23} fill={pal.fill} stroke={stroke} strokeWidth={1.75} />
          <line x1={-40} y1={0} x2={-6} y2={0} stroke={stroke} strokeWidth={1.75} />
          <line x1={-6} y1={-13} x2={-6} y2={13} stroke={stroke} strokeWidth={2.6} strokeLinecap="round" />
          <path d="M -6 -6 L 20 -21 L 20 -40" fill="none" stroke={stroke} strokeWidth={1.75} />
          <path d="M -6 6 L 20 21 L 20 40" fill="none" stroke={stroke} strokeWidth={1.75} />
          {isPnp ? (
            <polygon points="-2,-8 7,-17 10,-10.5" fill={stroke} />
          ) : (
            <polygon points="15,17 5.5,16.5 9,10" fill={stroke} />
          )}
          <text x={-23} y={-5.5} fontSize="8" fontWeight="700" fill={pal.inkMuted} style={MONO}>B</text>
          <text x={25} y={-24} fontSize="8" fontWeight="700" fill={pal.inkMuted} style={MONO}>{isPnp ? 'E' : 'C'}</text>
          <text x={25} y={31} fontSize="8" fontWeight="700" fill={pal.inkMuted} style={MONO}>{isPnp ? 'C' : 'E'}</text>
        </g>
      );
    }

    case 'mosfet-n':
    case 'mosfet-p': {
      const isPch = kind === 'mosfet-p';
      return (
        <g>
          <circle cx={4} cy={0} r={23} fill={pal.fill} stroke={stroke} strokeWidth={1.75} />
          <line x1={-40} y1={0} x2={-9} y2={0} stroke={stroke} strokeWidth={1.75} />
          <line x1={-9} y1={-13} x2={-9} y2={13} stroke={stroke} strokeWidth={2} />
          <line x1={-3.5} y1={-14} x2={-3.5} y2={-6} stroke={stroke} strokeWidth={2.2} />
          <line x1={-3.5} y1={-3} x2={-3.5} y2={3.5} stroke={stroke} strokeWidth={2.2} />
          <line x1={-3.5} y1={6.5} x2={-3.5} y2={14} stroke={stroke} strokeWidth={2.2} />
          <path d="M -3.5 -10.5 L 20 -10.5 L 20 -40" fill="none" stroke={stroke} strokeWidth={1.75} />
          <path d="M -3.5 10.5 L 20 10.5 L 20 40" fill="none" stroke={stroke} strokeWidth={1.75} />
          <path d="M -2.5 0 L 20 0 L 20 10.5" fill="none" stroke={stroke} strokeWidth={1.5} />
          {isPch ? (
            <polygon points="8.5,0 1.5,-3.6 1.5,3.6" fill={stroke} />
          ) : (
            <polygon points="-2.5,0 4.5,-3.6 4.5,3.6" fill={stroke} />
          )}
          <text x={-24} y={-5.5} fontSize="8" fontWeight="700" fill={pal.inkMuted} style={MONO}>G</text>
          <text x={25} y={-24} fontSize="8" fontWeight="700" fill={pal.inkMuted} style={MONO}>D</text>
          <text x={25} y={31} fontSize="8" fontWeight="700" fill={pal.inkMuted} style={MONO}>S</text>
        </g>
      );
    }

    case 'opamp':
      return (
        <g>
          <line x1={0} y1={-40} x2={0} y2={-15} stroke={pal.positive} strokeWidth={1.55} />
          <line x1={0} y1={40} x2={0} y2={15} stroke={pal.accent} strokeWidth={1.55} />
          <line x1={-40} y1={-20} x2={-26} y2={-20} stroke={stroke} strokeWidth={1.75} />
          <line x1={-40} y1={20} x2={-26} y2={20} stroke={stroke} strokeWidth={1.75} />
          <line x1={28} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.75} />
          <polygon points="-26,-28 -26,28 28,0" fill={pal.fill} stroke={stroke} strokeWidth={1.8} strokeLinejoin="round" />
          <text x={-19} y={-12} fontSize="11" fontWeight="800" fill={pal.positive} style={MONO}>+</text>
          <text x={-19} y={19} fontSize="11.5" fontWeight="800" fill={stroke} style={MONO}>−</text>
          <text x={5} y={-27} fontSize="7.2" fontWeight="700" fill={pal.positive} style={MONO}>V+</text>
          <text x={5} y={32} fontSize="7.2" fontWeight="700" fill={pal.accent} style={MONO}>V−</text>
        </g>
      );

    case 'transformer':
    case 'transformer-4pin':
      return (
        <g>
          <path
            d="M -40 -20 L -16 -20 A 4.8 5 0 0 1 -16 -10 A 4.8 5 0 0 1 -16 0 A 4.8 5 0 0 1 -16 10 A 4.8 5 0 0 1 -16 20 L -40 20"
            fill="none"
            stroke={stroke}
            strokeWidth={1.75}
          />
          <line x1={-2.5} y1={-20} x2={-2.5} y2={20} stroke={pal.amber} strokeWidth={1.8} />
          <line x1={2.5} y1={-20} x2={2.5} y2={20} stroke={pal.amber} strokeWidth={1.8} />
          <path
            d="M 40 -20 L 16 -20 A 4.8 5 0 0 0 16 -10 A 4.8 5 0 0 0 16 0 A 4.8 5 0 0 0 16 10 A 4.8 5 0 0 0 16 20 L 40 20"
            fill="none"
            stroke={stroke}
            strokeWidth={1.75}
          />
          {kind === 'transformer' && (
            <line x1={16} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.55} />
          )}
          <circle cx={-20} cy={-13} r={2} fill={pal.amber} />
          <circle cx={20} cy={-13} r={2} fill={pal.amber} />
        </g>
      );

    case 'dc-psu':
      return (
        <g>
          <line x1={0} y1={-40} x2={0} y2={-18} stroke={pal.positive} strokeWidth={1.85} />
          <line x1={0} y1={18} x2={0} y2={40} stroke={stroke} strokeWidth={1.85} />
          <circle cx={0} cy={0} r={18} fill={pal.fill} stroke={pal.emerald} strokeWidth={1.85} />
          <text x={0} y={-4} textAnchor="middle" fontSize="11.5" fontWeight="800" fill={pal.positive} style={MONO}>+</text>
          <text x={0} y={13} textAnchor="middle" fontSize="11.5" fontWeight="800" fill={stroke} style={MONO}>−</text>
        </g>
      );

    case 'ac-source':
      return (
        <g>
          <line x1={0} y1={-40} x2={0} y2={-18} stroke={pal.accent} strokeWidth={1.85} />
          <line x1={0} y1={18} x2={0} y2={40} stroke={stroke} strokeWidth={1.85} />
          <circle cx={0} cy={0} r={18} fill={pal.fill} stroke={pal.accent} strokeWidth={1.85} />
          <path
            d="M -10 0 Q -5 -9 0 0 T 10 0"
            fill="none"
            stroke={pal.accent}
            strokeWidth={1.9}
            strokeLinecap="round"
          />
        </g>
      );

    case 'dmm':
      return (
        <g>
          <line x1={0} y1={-40} x2={0} y2={-22} stroke={pal.positive} strokeWidth={1.8} />
          <line x1={0} y1={22} x2={0} y2={40} stroke={stroke} strokeWidth={1.8} />
          <rect x={-21} y={-22} width={42} height={44} rx={5.5} fill={pal.blockFill} stroke="#eab308" strokeWidth={1.8} />
          <rect x={-16} y={-17} width={32} height={14} rx={2} fill="#06131c" stroke="rgba(52,211,153,0.55)" strokeWidth={0.95} />
          <text x={0} y={-7.5} textAnchor="middle" fontSize="7.6" fontWeight="800" fill="#34d399" style={MONO}>
            DMM
          </text>
          <rect x={-9} y={1} width={18} height={14} rx={7} fill={pal.fill} stroke="#eab308" strokeWidth={1.25} />
          <line x1={0} y1={8} x2={-4.5} y2={3.5} stroke="#facc15" strokeWidth={1.6} strokeLinecap="round" />
          <text x={7.5} y={-26} fontSize="8.2" fontWeight="800" fill={pal.positive} style={MONO}>+</text>
          <text x={7.5} y={32} fontSize="8.2" fontWeight="800" fill={pal.inkMuted} style={MONO}>−</text>
        </g>
      );

    case 'gnd':
      return (
        <g stroke={stroke} strokeWidth={1.8} strokeLinecap="round">
          <line x1={0} y1={-20} x2={0} y2={0} />
          <line x1={-11} y1={0} x2={11} y2={0} />
          <line x1={-7} y1={4.5} x2={7} y2={4.5} />
          <line x1={-3} y1={9} x2={3} y2={9} />
        </g>
      );

    case 'rigol-probe':
      return (
        <g>
          {/* CH1 & CH2 straight leads */}
          <line x1={-40} y1={0} x2={-22} y2={0} stroke="#facc15" strokeWidth={1.8} />
          <line x1={-40} y1={20} x2={-22} y2={20} stroke="#22d3ee" strokeWidth={1.65} />
          {/* Clickable 2D RIGOL Oscilloscope block */}
          <rect x={-22} y={-20} width={58} height={44} rx={4.5} fill={pal.blockFill} stroke={pal.accent} strokeWidth={1.65} />
          {/* Jet-black miniature CRT graticule with glowing sine wave */}
          <rect x={-16} y={-15} width={46} height={22} rx={2.5} fill="#060d18" stroke="rgba(56,189,248,0.45)" strokeWidth={0.9} />
          <line x1={-16} y1={-4} x2={30} y2={-4} stroke="rgba(148,163,184,0.22)" strokeWidth={0.7} strokeDasharray="2 2" />
          <line x1={7} y1={-15} x2={7} y2={7} stroke="rgba(148,163,184,0.22)" strokeWidth={0.7} strokeDasharray="2 2" />
          <path
            d="M -13 -4 Q -7.5 -12.5 -2 -4 T 9 -4 T 20 -4 T 27 -4"
            fill="none"
            stroke="#facc15"
            strokeWidth={1.55}
            strokeLinecap="round"
          />
          <text x={-16} y={16.5} fontSize="6.4" fontWeight="800" fill="#facc15" style={MONO}>1</text>
          <text x={-9} y={16.5} fontSize="6.4" fontWeight="800" fill="#22d3ee" style={MONO}>2</text>
          <text x={13} y={16.5} textAnchor="middle" fontSize="6.8" fontWeight="800" fill={pal.accent} style={MONO}>
            RIGOL
          </text>
        </g>
      );

    // ==================== PHASE 14: IEEE 2D DIGITAL LOGIC GATES & COMMERCIAL PARTS ====================
    case 'gate-not':
      return (
        <g>
          <line x1={-40} y1={0} x2={-19} y2={0} stroke={stroke} strokeWidth={1.75} />
          <polygon points="-19,-16 -19,16 14,0" fill={pal.fill} stroke={stroke} strokeWidth={1.85} strokeLinejoin="round" />
          <circle cx={18.5} cy={0} r={4.2} fill={pal.fill} stroke={stroke} strokeWidth={1.75} />
          <line x1={22.7} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.75} />
        </g>
      );

    case 'gate-and':
    case 'gate-nand': {
      const isNand = kind === 'gate-nand';
      const arcStart = isNand ? -5 : -1;
      return (
        <g>
          <line x1={-40} y1={-20} x2={-22} y2={-20} stroke={stroke} strokeWidth={1.75} />
          <line x1={-40} y1={20} x2={-22} y2={20} stroke={stroke} strokeWidth={1.75} />
          <path
            d={`M -22 -24 L ${arcStart} -24 A 24 24 0 0 1 ${arcStart} 24 L -22 24 Z`}
            fill={pal.fill}
            stroke={stroke}
            strokeWidth={1.85}
            strokeLinejoin="round"
          />
          {isNand ? (
            <>
              <circle cx={23.2} cy={0} r={4.2} fill={pal.fill} stroke={stroke} strokeWidth={1.75} />
              <line x1={27.4} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.75} />
            </>
          ) : (
            <line x1={23} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.75} />
          )}
        </g>
      );
    }

    case 'gate-or':
    case 'gate-nor': {
      const isNor = kind === 'gate-nor';
      const tipX = isNor ? 19 : 24;
      return (
        <g>
          <line x1={-40} y1={-20} x2={-20} y2={-20} stroke={stroke} strokeWidth={1.75} />
          <line x1={-40} y1={20} x2={-20} y2={20} stroke={stroke} strokeWidth={1.75} />
          <path
            d={`M -24 -24 Q 4 -24 ${tipX} 0 Q 4 24 -24 24 Q -10 0 -24 -24 Z`}
            fill={pal.fill}
            stroke={stroke}
            strokeWidth={1.85}
            strokeLinejoin="round"
          />
          {isNor ? (
            <>
              <circle cx={23.5} cy={0} r={4.2} fill={pal.fill} stroke={stroke} strokeWidth={1.75} />
              <line x1={27.7} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.75} />
            </>
          ) : (
            <line x1={24} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.75} />
          )}
        </g>
      );
    }

    case 'gate-xor':
    case 'gate-xnor': {
      const isXnor = kind === 'gate-xnor';
      const tipX = isXnor ? 20 : 25;
      return (
        <g>
          <line x1={-40} y1={-20} x2={-22} y2={-20} stroke={stroke} strokeWidth={1.75} />
          <line x1={-40} y1={20} x2={-22} y2={20} stroke={stroke} strokeWidth={1.75} />
          {/* Authentic IEEE XOR double input arc */}
          <path
            d="M -25 -24 Q -12 0 -25 24"
            fill="none"
            stroke={stroke}
            strokeWidth={1.85}
            strokeLinecap="round"
          />
          <path
            d={`M -19 -24 Q 6 -24 ${tipX} 0 Q 6 24 -19 24 Q -6 0 -19 -24 Z`}
            fill={pal.fill}
            stroke={stroke}
            strokeWidth={1.85}
            strokeLinejoin="round"
          />
          {isXnor ? (
            <>
              <circle cx={24.5} cy={0} r={4.2} fill={pal.fill} stroke={stroke} strokeWidth={1.75} />
              <line x1={28.7} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.75} />
            </>
          ) : (
            <line x1={25} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.75} />
          )}
        </g>
      );
    }

    case 'led-rgb':
      return (
        <g>
          {/* Three individual RGB diode channels joining into Common Cathode (right) */}
          <line x1={-60} y1={-20} x2={-16} y2={-20} stroke="#ef4444" strokeWidth={1.65} />
          <line x1={-60} y1={0} x2={-16} y2={0} stroke="#22c55e" strokeWidth={1.65} />
          <line x1={-60} y1={20} x2={-16} y2={20} stroke="#3b82f6" strokeWidth={1.65} />
          <polygon points="-16,-26 -16,-14 -2,-20" fill="rgba(239,68,68,0.28)" stroke="#ef4444" strokeWidth={1.55} />
          <polygon points="-16,-6 -16,6 -2,0" fill="rgba(34,197,94,0.28)" stroke="#22c55e" strokeWidth={1.55} />
          <polygon points="-16,14 -16,26 -2,20" fill="rgba(59,130,246,0.28)" stroke="#3b82f6" strokeWidth={1.55} />
          {/* Shared Cathode Bus */}
          <line x1={-2} y1={-27} x2={-2} y2={27} stroke={stroke} strokeWidth={2} strokeLinecap="round" />
          <line x1={-2} y1={0} x2={60} y2={0} stroke={stroke} strokeWidth={1.75} />
          {/* Emitted photon arrows */}
          <g stroke={pal.amber} strokeWidth={1.3} strokeLinecap="round">
            <line x1={12} y1={-14} x2={22} y2={-24} />
            <polyline points="17,-24 22,-24 22,-19" fill="none" />
            <line x1={20} y1={-10} x2={30} y2={-20} />
            <polyline points="25,-20 30,-20 30,-15" fill="none" />
          </g>
          <text x={-48} y={-24} fontSize="7.4" fontWeight="800" fill="#ef4444" style={MONO}>R</text>
          <text x={-48} y={-4} fontSize="7.4" fontWeight="800" fill="#22c55e" style={MONO}>G</text>
          <text x={-48} y={16} fontSize="7.4" fontWeight="800" fill="#3b82f6" style={MONO}>B</text>
          <text x={32} y={12} fontSize="7.4" fontWeight="700" fill={pal.inkMuted} style={MONO}>CC</text>
        </g>
      );

    case 'sensor-ldr':
      return (
        <g>
          <circle cx={0} cy={0} r={10.5} fill={pal.fill} stroke={pal.inkMuted} strokeWidth={1.2} />
          <path
            d="M -20 0 L -11 0 L -9 -3.6 L -5.4 3.6 L -1.8 -3.6 L 1.8 3.6 L 5.4 -3.6 L 9 3.6 L 11 0 L 20 0"
            fill="none"
            stroke={stroke}
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Incoming light arrows pointing INTO LDR */}
          <g stroke={pal.amber} strokeWidth={1.25} strokeLinecap="round">
            <line x1={-9.5} y1={-14.5} x2={-3.8} y2={-8.8} />
            <polyline points="-6.5,-8.8 -3.8,-8.8 -3.8,-11.5" fill="none" />
            <line x1={-3.5} y1={-15.8} x2={2.2} y2={-10.1} />
            <polyline points="-0.5,-10.1 2.2,-10.1 2.2,-12.8" fill="none" />
          </g>
        </g>
      );

    case 'sensor-ntc':
      return (
        <g>
          <path
            d="M -20 0 L -12 0 L -10 -4.2 L -6 4.2 L -2 -4.2 L 2 4.2 L 6 -4.2 L 10 4.2 L 12 0 L 20 0"
            fill="none"
            stroke={stroke}
            strokeWidth={1.55}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* IEEE Thermistor hockey-stick slash + -t° */}
          <path d="M -10 8.5 L -5.5 8.5 L 8 -8.5" fill="none" stroke={pal.accent} strokeWidth={1.4} strokeLinecap="round" />
          <text x={9.5} y={9} fontSize="6.4" fontWeight="800" fill={pal.accent} style={MONO}>−t°</text>
        </g>
      );

    case 'reg-lm7805': {
      const regMeta =
        opts.catalogId === 'reg-lm7812'
          ? { title: 'LM7812', sub: '+12V REG', refPin: 'GND' }
          : opts.catalogId === 'reg-lm317t'
            ? { title: 'LM317T', sub: 'ADJ REG', refPin: 'ADJ' }
            : { title: 'LM7805', sub: '+5V REG', refPin: 'GND' };
      return (
        <g>
          <line x1={-60} y1={0} x2={-34} y2={0} stroke={pal.positive} strokeWidth={1.75} />
          <line x1={34} y1={0} x2={60} y2={0} stroke={pal.emerald} strokeWidth={1.75} />
          <line x1={0} y1={20} x2={0} y2={40} stroke={pal.negative} strokeWidth={1.75} />
          <rect x={-34} y={-20} width={68} height={40} rx={4} fill={pal.blockFill} stroke={stroke} strokeWidth={1.8} />
          <text x={0} y={-3} textAnchor="middle" fontSize="8.8" fontWeight="800" fill={pal.accent} style={MONO}>{regMeta.title}</text>
          <text x={0} y={9} textAnchor="middle" fontSize="7.4" fontWeight="700" fill={pal.emerald} style={MONO}>{regMeta.sub}</text>
          <text x={-29} y={-8} fontSize="6.8" fontWeight="700" fill={pal.positive} style={MONO}>IN</text>
          <text x={29} y={-8} textAnchor="end" fontSize="6.8" fontWeight="700" fill={pal.emerald} style={MONO}>OUT</text>
          <text x={5} y={32} fontSize="6.8" fontWeight="700" fill={pal.inkMuted} style={MONO}>{regMeta.refPin}</text>
        </g>
      );
    }

    case 'battery-9v':
      return (
        <g>
          <line x1={0} y1={-40} x2={0} y2={-13} stroke={pal.positive} strokeWidth={1.85} />
          <line x1={0} y1={13} x2={0} y2={40} stroke={stroke} strokeWidth={1.85} />
          {/* Dual battery cell plates */}
          <line x1={-15} y1={-13} x2={15} y2={-13} stroke={pal.positive} strokeWidth={2} strokeLinecap="round" />
          <line x1={-8} y1={-4.5} x2={8} y2={-4.5} stroke={stroke} strokeWidth={3.2} strokeLinecap="round" />
          <line x1={-15} y1={4.5} x2={15} y2={4.5} stroke={pal.positive} strokeWidth={2} strokeLinecap="round" />
          <line x1={-8} y1={13} x2={8} y2={13} stroke={stroke} strokeWidth={3.2} strokeLinecap="round" />
          <text x={11} y={-20} fontSize="9.5" fontWeight="800" fill={pal.positive} style={MONO}>+</text>
          <text x={11} y={26} fontSize="10" fontWeight="800" fill={pal.inkMuted} style={MONO}>−</text>
        </g>
      );

    case 'switch-spdt': {
      const pos2 = Boolean(opts.switchClosed);
      return (
        <g>
          <line x1={-40} y1={0} x2={-14} y2={0} stroke={stroke} strokeWidth={1.75} />
          <line x1={14} y1={-20} x2={40} y2={-20} stroke={stroke} strokeWidth={1.75} />
          <line x1={14} y1={20} x2={40} y2={20} stroke={stroke} strokeWidth={1.75} />
          <circle cx={-14} cy={0} r={2.8} fill={pal.fill} stroke={stroke} strokeWidth={1.65} />
          <circle cx={14} cy={-20} r={2.8} fill={pal.fill} stroke={stroke} strokeWidth={1.65} />
          <circle cx={14} cy={20} r={2.8} fill={pal.fill} stroke={stroke} strokeWidth={1.65} />
          <line
            x1={-11.5}
            y1={0}
            x2={12}
            y2={pos2 ? 18 : -18}
            stroke={pal.emerald}
            strokeWidth={2.1}
            strokeLinecap="round"
          />
          <text x={24} y={-24} fontSize="7.2" fontWeight="700" fill={pal.inkMuted} style={MONO}>1</text>
          <text x={24} y={14} fontSize="7.2" fontWeight="700" fill={pal.inkMuted} style={MONO}>2</text>
        </g>
      );
    }

    case 'motor-dc':
      return (
        <g>
          <line x1={-40} y1={0} x2={-22} y2={0} stroke={pal.positive} strokeWidth={1.8} />
          <line x1={22} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.8} />
          {/* Commutator brush blocks */}
          <rect x={-22} y={-5.5} width={5} height={11} rx={1} fill={pal.amber} stroke={stroke} strokeWidth={1.2} />
          <rect x={17} y={-5.5} width={5} height={11} rx={1} fill={pal.amber} stroke={stroke} strokeWidth={1.2} />
          <circle cx={0} cy={0} r={17} fill={pal.fill} stroke={stroke} strokeWidth={1.85} />
          <text x={0} y={4.5} textAnchor="middle" fontSize="13" fontWeight="800" fill={pal.accent} style={MONO}>M</text>
          <text x={-31} y={-6} fontSize="8" fontWeight="800" fill={pal.positive} style={MONO}>+</text>
          <text x={28} y={-6} fontSize="8.5" fontWeight="800" fill={pal.inkMuted} style={MONO}>−</text>
        </g>
      );

    case 'motor-gearbox':
      return (
        <g>
          <line x1={-40} y1={0} x2={-22} y2={0} stroke={pal.positive} strokeWidth={1.8} />
          <line x1={22} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.8} />
          <rect x={-22} y={-14} width={44} height={28} rx={4} fill="rgba(250,204,21,0.12)" stroke="#eab308" strokeWidth={1.7} />
          <circle cx={-4} cy={0} r={10} fill={pal.fill} stroke={stroke} strokeWidth={1.5} />
          <text x={-4} y={3.5} textAnchor="middle" fontSize="10" fontWeight="800" fill="#eab308" style={MONO}>M</text>
          <circle cx={12} cy={0} r={6} fill="none" stroke={stroke} strokeWidth={1.4} strokeDasharray="2 1.5" />
          <text x={-31} y={-6} fontSize="8" fontWeight="800" fill={pal.positive} style={MONO}>+</text>
          <text x={28} y={-6} fontSize="8.5" fontWeight="800" fill={pal.inkMuted} style={MONO}>−</text>
        </g>
      );

    case 'motor-bldc-fan':
      return (
        <g>
          <line x1={-40} y1={0} x2={-20} y2={0} stroke={pal.positive} strokeWidth={1.8} />
          <line x1={20} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.8} />
          <rect x={-20} y={-18} width={40} height={36} rx={4} fill={pal.fill} stroke={stroke} strokeWidth={1.7} />
          <circle cx={0} cy={0} r={13} fill="none" stroke={pal.accent} strokeWidth={1.4} />
          <path d="M 0 0 L -7 -7 M 0 0 L 8 -5 M 0 0 L 5 8 M 0 0 L -8 5" stroke={pal.accent} strokeWidth={2.0} strokeLinecap="round" />
          <circle cx={0} cy={0} r={3.2} fill={pal.accent} />
          <text x={-31} y={-6} fontSize="8" fontWeight="800" fill={pal.positive} style={MONO}>+</text>
          <text x={28} y={-6} fontSize="8.5" fontWeight="800" fill={pal.inkMuted} style={MONO}>−</text>
        </g>
      );

    case 'motor-stepper':
      return (
        <g>
          <line x1={0} y1={-60} x2={0} y2={-44} stroke={pal.positive} strokeWidth={1.8} />
          <line x1={-60} y1={-40} x2={-30} y2={-40} stroke={stroke} strokeWidth={1.6} />
          <line x1={-60} y1={-20} x2={-30} y2={-20} stroke={stroke} strokeWidth={1.6} />
          <line x1={-60} y1={0} x2={-30} y2={0} stroke={stroke} strokeWidth={1.6} />
          <line x1={-60} y1={20} x2={-30} y2={20} stroke={stroke} strokeWidth={1.6} />
          <rect x={-30} y={-44} width={74} height={74} rx={6} fill={pal.fill} stroke={stroke} strokeWidth={1.8} />
          <circle cx={14} cy={-7} r={18} fill="rgba(56,189,248,0.10)" stroke={pal.accent} strokeWidth={1.6} />
          <text x={14} y={-3.5} textAnchor="middle" fontSize="9.5" fontWeight="800" fill={pal.accent} style={MONO}>STP</text>
          <text x={-26} y={-37} fontSize="6.8" fontWeight="700" fill={pal.inkMuted} style={MONO}>IN1</text>
          <text x={-26} y={-17} fontSize="6.8" fontWeight="700" fill={pal.inkMuted} style={MONO}>IN2</text>
          <text x={-26} y={3} fontSize="6.8" fontWeight="700" fill={pal.inkMuted} style={MONO}>IN3</text>
          <text x={-26} y={23} fontSize="6.8" fontWeight="700" fill={pal.inkMuted} style={MONO}>IN4</text>
          <text x={6} y={-48} fontSize="7" fontWeight="800" fill={pal.positive} style={MONO}>COM</text>
        </g>
      );

    // ==================== PHASE 52: IEEE DISCRETE SPECIALTY SYMBOLS ====================
    case 'crystal-hc49s':
      return (
        <g stroke={stroke} strokeWidth={1.55} strokeLinecap="round" fill="none">
          <line x1={-20} y1={0} x2={-6.5} y2={0} />
          <line x1={6.5} y1={0} x2={20} y2={0} />
          <line x1={-6.5} y1={-7.5} x2={-6.5} y2={7.5} strokeWidth={1.9} />
          <rect x={-3} y={-9} width={6} height={18} rx={1} fill={pal.fill} stroke={pal.accent} strokeWidth={1.55} />
          <line x1={6.5} y1={-7.5} x2={6.5} y2={7.5} strokeWidth={1.9} />
        </g>
      );

    case 'diode-varactor':
      return (
        <g>
          <line x1={-20} y1={0} x2={-6.5} y2={0} stroke={stroke} strokeWidth={1.55} />
          <line x1={8.5} y1={0} x2={20} y2={0} stroke={stroke} strokeWidth={1.55} />
          <polygon points="-6.5,-5.8 -6.5,5.8 4,0" fill={pal.fill} stroke={stroke} strokeWidth={1.55} strokeLinejoin="round" />
          {/* Dual parallel capacitor plates forming IEEE Varactor cathode */}
          <line x1={5.2} y1={-6.5} x2={5.2} y2={6.5} stroke={pal.accent} strokeWidth={1.85} />
          <line x1={8.4} y1={-6.5} x2={8.4} y2={6.5} stroke={pal.accent} strokeWidth={1.85} />
        </g>
      );

    case 'cap-trimmer':
      return (
        <g>
          <line x1={-20} y1={0} x2={-3} y2={0} stroke={stroke} strokeWidth={1.55} />
          <line x1={3} y1={0} x2={20} y2={0} stroke={stroke} strokeWidth={1.55} />
          <line x1={-3} y1={-8} x2={-3} y2={8} stroke={stroke} strokeWidth={1.85} />
          <line x1={3} y1={-8} x2={3} y2={8} stroke={stroke} strokeWidth={1.85} />
          {/* IEEE trimmer diagonal T-bar arrow */}
          <line x1={-9.5} y1={8.5} x2={8.5} y2={-8.5} stroke={pal.accent} strokeWidth={1.45} />
          <line x1={6} y1={-11} x2={11} y2={-6} stroke={pal.accent} strokeWidth={1.7} />
        </g>
      );

    case 'scr-thyristor':
      return (
        <g>
          <line x1={0} y1={-40} x2={0} y2={-12} stroke={stroke} strokeWidth={1.8} />
          <line x1={0} y1={12} x2={0} y2={40} stroke={stroke} strokeWidth={1.8} />
          <polygon points="-13,-12 13,-12 0,11" fill={pal.fill} stroke={stroke} strokeWidth={1.85} strokeLinejoin="round" />
          <line x1={-14} y1={11} x2={14} y2={11} stroke={stroke} strokeWidth={2.2} />
          {/* Gate lead entering cathode bar */}
          <polyline points="-40,20 -18,20 -8,11" fill="none" stroke={pal.accent} strokeWidth={1.7} strokeLinecap="round" />
          <text x={11} y={-18} fontSize="7.2" fontWeight="800" fill={pal.inkMuted} style={MONO}>SCR</text>
        </g>
      );

    case 'triac-power':
      return (
        <g>
          <line x1={0} y1={-40} x2={0} y2={-13} stroke={stroke} strokeWidth={1.8} />
          <line x1={0} y1={13} x2={0} y2={40} stroke={stroke} strokeWidth={1.8} />
          <line x1={-16} y1={-13} x2={16} y2={-13} stroke={stroke} strokeWidth={2.0} />
          <line x1={-16} y1={13} x2={16} y2={13} stroke={stroke} strokeWidth={2.0} />
          {/* Anti-parallel dual triangles */}
          <polygon points="-14,-13 2,-13 -6,13" fill={pal.fill} stroke={stroke} strokeWidth={1.7} />
          <polygon points="-2,13 14,13 6,-13" fill={pal.fill} stroke={stroke} strokeWidth={1.7} />
          <polyline points="-40,20 -19,20 -11,13" fill="none" stroke={pal.accent} strokeWidth={1.7} strokeLinecap="round" />
        </g>
      );

    case 'igbt-power':
      return (
        <g>
          <circle cx={6} cy={0} r={22} fill="none" stroke={pal.inkMuted} strokeWidth={1.1} opacity={0.45} />
          {/* Insulated MOSFET gate bar + parallel channel bar */}
          <line x1={-40} y1={0} x2={-8} y2={0} stroke={pal.accent} strokeWidth={1.8} />
          <line x1={-8} y1={-13} x2={-8} y2={13} stroke={pal.accent} strokeWidth={2.2} />
          <line x1={-2} y1={-15} x2={-2} y2={15} stroke={stroke} strokeWidth={2.3} />
          {/* BJT Collector & Emitter diagonals w/ outward arrow */}
          <line x1={-2} y1={-6} x2={20} y2={-22} stroke={stroke} strokeWidth={1.8} />
          <line x1={20} y1={-40} x2={20} y2={-22} stroke={stroke} strokeWidth={1.8} />
          <line x1={-2} y1={6} x2={20} y2={22} stroke={stroke} strokeWidth={1.8} />
          <line x1={20} y1={22} x2={20} y2={40} stroke={stroke} strokeWidth={1.8} />
          <polygon points="10,15 19,21 14,11" fill={stroke} />
        </g>
      );

    case 'diode-tl431':
      return (
        <g>
          <line x1={0} y1={-40} x2={0} y2={-12} stroke={stroke} strokeWidth={1.8} />
          <line x1={0} y1={12} x2={0} y2={40} stroke={stroke} strokeWidth={1.8} />
          {/* Zener-style shunt reference diode pointing upward (A bottom -> K top) */}
          <polygon points="-13,12 13,12 0,-11" fill={pal.fill} stroke={stroke} strokeWidth={1.85} strokeLinejoin="round" />
          <polyline points="-15,-7 -12,-12 12,-12 15,-17" fill="none" stroke={stroke} strokeWidth={2.0} strokeLinecap="round" />
          <line x1={-40} y1={0} x2={-7} y2={0} stroke={pal.accent} strokeWidth={1.8} />
          <text x={11} y={24} fontSize="7" fontWeight="800" fill={pal.accent} style={MONO}>REF</text>
        </g>
      );

    case 'jfet-nch':
      return (
        <g>
          <circle cx={4} cy={0} r={22} fill="none" stroke={pal.inkMuted} strokeWidth={1.1} opacity={0.45} />
          <line x1={-40} y1={0} x2={-5} y2={0} stroke={pal.accent} strokeWidth={1.8} />
          <polygon points="-13,-4 -5,0 -13,4" fill={pal.accent} />
          <line x1={-4} y1={-16} x2={-4} y2={16} stroke={stroke} strokeWidth={2.4} />
          <polyline points="-4,-12 20,-12 20,-40" fill="none" stroke={stroke} strokeWidth={1.8} />
          <polyline points="-4,12 20,12 20,40" fill="none" stroke={stroke} strokeWidth={1.8} />
        </g>
      );

    case 'diode-diac':
      return (
        <g>
          <line x1={-40} y1={0} x2={-12} y2={0} stroke={stroke} strokeWidth={1.8} />
          <line x1={12} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.8} />
          <line x1={-12} y1={-13} x2={-12} y2={13} stroke={stroke} strokeWidth={2.0} />
          <line x1={12} y1={-13} x2={12} y2={13} stroke={stroke} strokeWidth={2.0} />
          <polygon points="-12,-11 -12,1 12,-5" fill={pal.fill} stroke={stroke} strokeWidth={1.6} />
          <polygon points="12,-1 12,11 -12,5" fill={pal.fill} stroke={stroke} strokeWidth={1.6} />
        </g>
      );

    case 'photodiode':
      return (
        <g>
          <line x1={-40} y1={0} x2={-11} y2={0} stroke={stroke} strokeWidth={1.8} />
          <line x1={11} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.8} />
          <polygon points="-11,-11 -11,11 11,0" fill={pal.fill} stroke={stroke} strokeWidth={1.8} />
          <line x1={11} y1={-11} x2={11} y2={11} stroke={stroke} strokeWidth={2.1} />
          <polyline points="-14,-22 -6,-14" stroke="#facc15" strokeWidth={1.5} />
          <polyline points="-3,-22 5,-14" stroke="#facc15" strokeWidth={1.5} />
        </g>
      );

    case 'phototransistor':
      return (
        <g>
          <circle cx={4} cy={0} r={20} fill="none" stroke={pal.inkMuted} strokeWidth={1.2} opacity={0.6} />
          <line x1={-4} y1={-12} x2={-4} y2={12} stroke={stroke} strokeWidth={2.2} />
          <polyline points="-4,-5 0,-18 0,-40" fill="none" stroke={stroke} strokeWidth={1.8} />
          <polyline points="-4,5 0,18 0,40" fill="none" stroke={stroke} strokeWidth={1.8} />
          <polyline points="-26,-12 -14,-5" stroke="#facc15" strokeWidth={1.5} />
          <polyline points="-26,0 -14,7" stroke="#facc15" strokeWidth={1.5} />
        </g>
      );

    case 'opto-pc817':
    case 'opto-moc3021':
    case 'relay-ssr':
      return (
        <g>
          <rect x={-38} y={-30} width={76} height={60} rx={5} fill={pal.fill} stroke={stroke} strokeWidth={1.6} />
          <line x1={-60} y1={-20} x2={-24} y2={-20} stroke={stroke} strokeWidth={1.7} />
          <line x1={-60} y1={20} x2={-24} y2={20} stroke={stroke} strokeWidth={1.7} />
          <line x1={-24} y1={-20} x2={-24} y2={20} stroke={stroke} strokeWidth={1.5} />
          <polygon points="-31,-7 -17,-7 -24,7" fill={pal.accent} stroke={stroke} strokeWidth={1.3} />
          <line x1={-31} y1={7} x2={-17} y2={7} stroke={stroke} strokeWidth={1.8} />
          <line x1={-8} y1={-4} x2={7} y2={-4} stroke="#facc15" strokeWidth={1.4} />
          <line x1={-8} y1={4} x2={7} y2={4} stroke="#facc15" strokeWidth={1.4} />
          <line x1={24} y1={-20} x2={60} y2={-20} stroke={stroke} strokeWidth={1.7} />
          <line x1={24} y1={20} x2={60} y2={20} stroke={stroke} strokeWidth={1.7} />
          <line x1={24} y1={-20} x2={24} y2={20} stroke={stroke} strokeWidth={1.7} strokeDasharray={kind === 'opto-pc817' ? undefined : '4 3'} />
        </g>
      );

    case 'varistor-mov':
    case 'fuse-ptc':
      return (
        <g>
          <line x1={-40} y1={0} x2={-18} y2={0} stroke={stroke} strokeWidth={1.8} />
          <line x1={18} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.8} />
          <rect x={-18} y={-9} width={36} height={18} rx={2} fill={pal.fill} stroke={stroke} strokeWidth={1.8} />
          <polyline points="-14,14 -8,14 8,-14 14,-14" fill="none" stroke={pal.accent} strokeWidth={1.8} />
          <text x={0} y={3} textAnchor="middle" fontSize="7" fontWeight="800" fill={pal.inkMuted} style={MONO}>
            {kind === 'varistor-mov' ? 'MOV' : 'PTC'}
          </text>
        </g>
      );

    case 'speaker-8ohm':
      return (
        <g>
          <line x1={-40} y1={-20} x2={-16} y2={-20} stroke={stroke} strokeWidth={1.8} />
          <line x1={-40} y1={20} x2={-16} y2={20} stroke={stroke} strokeWidth={1.8} />
          <rect x={-16} y={-14} width={14} height={28} fill={pal.fill} stroke={stroke} strokeWidth={1.8} />
          <polygon points="-2,-14 22,-28 22,28 -2,14" fill={pal.fill} stroke={stroke} strokeWidth={1.8} strokeLinejoin="round" />
        </g>
      );

    case 'piezo-disc':
      return (
        <g>
          <line x1={-40} y1={0} x2={-14} y2={0} stroke={stroke} strokeWidth={1.8} />
          <line x1={14} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.8} />
          <line x1={-14} y1={-14} x2={-14} y2={14} stroke={stroke} strokeWidth={2.2} />
          <line x1={14} y1={-14} x2={14} y2={14} stroke={stroke} strokeWidth={2.2} />
          <rect x={-8} y={-12} width={16} height={24} fill={pal.fill} stroke={pal.accent} strokeWidth={1.7} />
        </g>
      );

    case 'mic-electret':
      return (
        <g>
          <circle cx={-4} cy={0} r={18} fill={pal.fill} stroke={stroke} strokeWidth={1.8} />
          <line x1={-22} y1={-16} x2={-22} y2={16} stroke={pal.accent} strokeWidth={2.6} />
          <line x1={12} y1={-10} x2={40} y2={-20} stroke={stroke} strokeWidth={1.8} />
          <line x1={12} y1={10} x2={40} y2={20} stroke={stroke} strokeWidth={1.8} />
        </g>
      );

    case 'switch-reed':
      return (
        <g>
          <ellipse cx={0} cy={0} rx={24} ry={10} fill="none" stroke={pal.inkMuted} strokeWidth={1.4} />
          <line x1={-40} y1={0} x2={-10} y2={0} stroke={stroke} strokeWidth={1.8} />
          <line x1={10} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.8} />
          <line x1={-10} y1={0} x2={10} y2={opts.switchClosed ? 0 : -6} stroke={pal.accent} strokeWidth={2.0} />
        </g>
      );

    case 'solar-cell':
      return (
        <g>
          <circle cx={0} cy={0} r={22} fill={pal.fill} stroke={stroke} strokeWidth={1.8} />
          <line x1={-10} y1={-6} x2={10} y2={-6} stroke={stroke} strokeWidth={2.4} />
          <line x1={-6} y1={6} x2={6} y2={6} stroke={stroke} strokeWidth={1.8} />
          <line x1={18} y1={-12} x2={40} y2={-20} stroke={stroke} strokeWidth={1.8} />
          <line x1={18} y1={12} x2={40} y2={20} stroke={stroke} strokeWidth={1.8} />
          <polyline points="-32,-20 -20,-12" stroke="#facc15" strokeWidth={1.6} />
          <polyline points="-32,-8 -20,0" stroke="#facc15" strokeWidth={1.6} />
        </g>
      );

    case 'peltier-tec':
      return (
        <g>
          <rect x={-16} y={-24} width={44} height={48} rx={4} fill={pal.fill} stroke={stroke} strokeWidth={1.8} />
          <line x1={-40} y1={-20} x2={-16} y2={-20} stroke="#ef4444" strokeWidth={1.8} />
          <line x1={-40} y1={20} x2={-16} y2={20} stroke={stroke} strokeWidth={1.8} />
          <text x={6} y={-5} textAnchor="middle" fontSize="8" fontWeight="900" fill="#38bdf8" style={MONO}>TEC</text>
          <text x={6} y={10} textAnchor="middle" fontSize="7" fontWeight="700" fill="#f97316" style={MONO}>❄ / 🔥</text>
        </g>
      );

    case 'relay-spdt-5p':
      return (
        <g>
          <rect x={-44} y={-34} width={88} height={68} rx={4} fill={pal.fill} stroke={pal.inkMuted} strokeWidth={1.3} strokeDasharray="4 3" />
          <rect x={-36} y={-16} width={16} height={32} fill="none" stroke={stroke} strokeWidth={1.8} />
          <line x1={-60} y1={-20} x2={-28} y2={-20} stroke={stroke} strokeWidth={1.7} />
          <line x1={-60} y1={20} x2={-28} y2={20} stroke={stroke} strokeWidth={1.7} />
          <line x1={-28} y1={-20} x2={-28} y2={-16} stroke={stroke} strokeWidth={1.7} />
          <line x1={-28} y1={16} x2={-28} y2={20} stroke={stroke} strokeWidth={1.7} />
          <line x1={20} y1={0} x2={60} y2={0} stroke={stroke} strokeWidth={1.8} />
          <line x1={32} y1={-40} x2={60} y2={-40} stroke={stroke} strokeWidth={1.7} />
          <line x1={32} y1={40} x2={60} y2={40} stroke={stroke} strokeWidth={1.7} />
          <line x1={20} y1={0} x2={34} y2={22} stroke={pal.accent} strokeWidth={2.0} />
        </g>
      );

    case 'conn-sma-rf':
      return (
        <g>
          <circle cx={0} cy={0} r={16} fill={pal.fill} stroke={stroke} strokeWidth={1.9} />
          <circle cx={0} cy={0} r={4} fill={pal.accent} />
          <line x1={4} y1={0} x2={40} y2={0} stroke={pal.accent} strokeWidth={1.9} />
          <line x1={0} y1={16} x2={0} y2={40} stroke={stroke} strokeWidth={1.8} />
          <polyline points="-40,20 -16,20 -12,12" fill="none" stroke={stroke} strokeWidth={1.6} />
        </g>
      );

    case 'terminal-2p':
      return (
        <g>
          <rect x={-18} y={-28} width={34} height={56} rx={4} fill={pal.fill} stroke={stroke} strokeWidth={1.8} />
          <circle cx={0} cy={-20} r={5} fill="none" stroke={pal.accent} strokeWidth={1.8} />
          <circle cx={0} cy={20} r={5} fill="none" stroke={pal.accent} strokeWidth={1.8} />
          <line x1={5} y1={-20} x2={40} y2={-20} stroke={stroke} strokeWidth={1.8} />
          <line x1={5} y1={20} x2={40} y2={20} stroke={stroke} strokeWidth={1.8} />
        </g>
      );

    case 'antenna-monopole':
      return (
        <g>
          <line x1={-40} y1={0} x2={0} y2={0} stroke={stroke} strokeWidth={1.8} />
          <line x1={0} y1={0} x2={0} y2={-32} stroke={pal.accent} strokeWidth={2.1} />
          <polyline points="-18,-32 0,-12 18,-32" fill="none" stroke={pal.accent} strokeWidth={2.0} strokeLinejoin="round" />
          <line x1={0} y1={14} x2={0} y2={40} stroke={stroke} strokeWidth={1.6} strokeDasharray="3 2" />
        </g>
      );

    case 'antenna-dipole':
      return (
        <g>
          <line x1={-40} y1={-20} x2={0} y2={-20} stroke={stroke} strokeWidth={1.8} />
          <line x1={-40} y1={20} x2={0} y2={20} stroke={stroke} strokeWidth={1.8} />
          <line x1={0} y1={-20} x2={0} y2={-6} stroke={stroke} strokeWidth={1.8} />
          <line x1={0} y1={20} x2={0} y2={6} stroke={stroke} strokeWidth={1.8} />
          <line x1={12} y1={-34} x2={12} y2={-5} stroke={pal.accent} strokeWidth={2.4} />
          <line x1={12} y1={5} x2={12} y2={34} stroke={pal.accent} strokeWidth={2.4} />
          <line x1={0} y1={-6} x2={12} y2={-6} stroke={pal.accent} strokeWidth={1.8} />
          <line x1={0} y1={6} x2={12} y2={6} stroke={pal.accent} strokeWidth={1.8} />
        </g>
      );

    case 'antenna-loop':
      return (
        <g>
          <line x1={-40} y1={-20} x2={-16} y2={-20} stroke={stroke} strokeWidth={1.8} />
          <line x1={-40} y1={20} x2={-16} y2={20} stroke={stroke} strokeWidth={1.8} />
          <path d="M -16 -20 C -2 -20 -2 -7 -16 -7 C -2 -7 -2 7 -16 7 C -2 7 -2 20 -16 20" fill="none" stroke={pal.accent} strokeWidth={2.0} />
          <line x1={-8} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={1.8} />
          {/* Ferrite core twin bars */}
          <line x1={6} y1={-24} x2={6} y2={24} stroke={stroke} strokeWidth={2.0} />
          <line x1={11} y1={-24} x2={11} y2={24} stroke={stroke} strokeWidth={2.0} />
        </g>
      );

    case 'antenna-patch':
      return (
        <g>
          <line x1={-40} y1={0} x2={-18} y2={0} stroke={stroke} strokeWidth={1.8} />
          <rect x={-18} y={-22} width={44} height={44} rx={3} fill={pal.fill} stroke={pal.accent} strokeWidth={2.0} />
          <rect x={-11} y={-15} width={30} height={30} rx={2} fill="none" stroke={pal.accent} strokeWidth={1.4} strokeDasharray="3 2" />
          <line x1={0} y1={22} x2={0} y2={40} stroke={stroke} strokeWidth={1.8} />
          <text x={4} y={4} textAnchor="middle" fontSize="7" fontWeight="900" fill={pal.accent} style={MONO}>2.4G</text>
        </g>
      );

    default:
      return renderIotOrIcBlock(
        kind,
        def,
        pal,
        opts.designator ?? '',
        opts.sevenSegColor,
        opts.catalogId,
        opts.value
      );
  }
}

/**
 * Physical-2D component renderer for the 2D Schematic Studio (`visualMode === 'physical'`).
 * Renders realistic colorful upright 2D component bodies aligned pixel-for-pixel with
 * real-world physical pin positions (bottom leads for radial caps, LEDs, RGB LEDs, BJTs,
 * MOSFETs, regulators, pots, drum inductors, sensors; top snaps for 9V battery; DIP-8
 * left/right leads for op-amps; axial left/right leads for resistors, diodes, fuses).
 */
function renderPhysicalSymbolGeometry(
  kind: SchematicSymbolKind,
  def: SchematicSymbolDefinition,
  pal: SchematicThemePalette,
  opts: {
    ledColor?: string;
    ledBrightness?: number;
    sevenSegColor?: SevenSegColorId;
    switchClosed?: boolean;
    wiperPosition?: number;
    designator?: string;
    catalogId?: string;
    value?: string;
    burned?: boolean;
  }
): React.ReactNode {
  const leadCol = '#cbd5e1';
  const cid = opts.catalogId ?? '';

  // Helper: draw metallic leads from body edge out to every pin in `def.pins`
  const renderPinLeads = (strokeColor = leadCol, strokeW = 2.0) => (
    <>
      {def.pins.map((p) => (
        <line
          key={`pl-${p.pinId}`}
          x1={p.x * 0.42}
          y1={p.y * 0.42}
          x2={p.x}
          y2={p.y}
          stroke={strokeColor}
          strokeWidth={strokeW}
          strokeLinecap="round"
        />
      ))}
    </>
  );

  // Helper: render neat bottom-exiting radial legs (bending smoothly from narrow body exits to 20px-grid pin tips)
  const renderBottomLegs = (
    bodyBottomY: number,
    exitMap: Array<{ pin: SchematicPinSpec; bodyX: number; color?: string; labelText?: string }>
  ) => (
    <g>
      {exitMap.map(({ pin, bodyX, color, labelText }) => {
        const elbowY = bodyBottomY + (pin.y - bodyBottomY) * 0.45;
        const d =
          Math.abs(bodyX - pin.x) < 0.5
            ? `M ${bodyX} ${bodyBottomY} L ${pin.x} ${pin.y}`
            : `M ${bodyX} ${bodyBottomY} L ${bodyX} ${elbowY} L ${pin.x} ${elbowY} L ${pin.x} ${pin.y}`;
        return (
          <g key={`bl-${pin.pinId}`}>
            <path
              d={d}
              fill="none"
              stroke={color ?? leadCol}
              strokeWidth={2.05}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {labelText && (
              <text
                x={pin.x + (pin.x < 0 ? -5.5 : pin.x > 0 ? 5.5 : 0)}
                y={pin.y - 4.5}
                textAnchor={pin.x < 0 ? 'end' : pin.x > 0 ? 'start' : 'middle'}
                fontSize="5.8"
                fontWeight="800"
                fill={color ?? '#94a3b8'}
                style={MONO}
              >
                {labelText}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );

  // Ground, RIGOL Scope, DMM keep their ultra-clear schematic/hardware icons
  if (kind === 'gnd' || kind === 'rigol-probe' || kind === 'dmm') {
    return renderSymbolGeometry(kind, def, pal, opts);
  }

  // Adjustable V DC Source (`battery-box-dc`) — red (+) & black (−) terminals at BOTTOM
  if (cid === 'battery-box-dc') {
    const pPos = def.pins.find((p) => p.pinId === '+') ?? def.pins[0];
    const pNeg = def.pins.find((p) => p.pinId === '-') ?? def.pins[1];
    return (
      <g>
        {pPos && pNeg &&
          renderBottomLegs(18, [
            { pin: pPos, bodyX: -11, color: '#ef4444', labelText: '+' },
            { pin: pNeg, bodyX: 11, color: '#94a3b8', labelText: '−' },
          ])}
        {/* Closed matte-black V DC pack enclosure */}
        <rect x={-20} y={-28} width={40} height={46} rx={4.5} fill="#181c24" stroke="#475569" strokeWidth={1.3} />
        <rect x={-16} y={-24} width={32} height={34} rx={2.5} fill="#11151c" stroke="#334155" strokeWidth={0.8} />
        {/* Snap-shut sliding cover thumb ridges */}
        <line x1={-8} y1={-6} x2={8} y2={-6} stroke="#475569" strokeWidth={1.1} strokeLinecap="round" />
        <line x1={-8} y1={-2.5} x2={8} y2={-2.5} stroke="#475569" strokeWidth={1.1} strokeLinecap="round" />
        <line x1={-8} y1={1} x2={8} y2={1} stroke="#475569" strokeWidth={1.1} strokeLinecap="round" />
        {/* Bottom Red (+) and Black (−) terminal sockets */}
        <circle cx={-11} cy={18} r={3.2} fill="#dc2626" stroke="#fca5a5" strokeWidth={0.8} />
        <circle cx={11} cy={18} r={3.2} fill="#1e293b" stroke="#94a3b8" strokeWidth={0.8} />
        <text x={0} y={-14} textAnchor="middle" fontSize="6.8" fontWeight="800" fill="#38bdf8" style={MONO}>
          V DC
        </text>
        <text x={0} y={8} textAnchor="middle" fontSize="6.4" fontWeight="700" fill="#facc15" style={MONO}>
          {opts.value ?? '10 V'}
        </text>
      </g>
    );
  }

  // 9V 6F22 Rectangular Battery — BOTH snap terminals (+ / −) on TOP!
  if (kind === 'battery-9v') {
    const pPos = def.pins.find((p) => p.pinId === '+') ?? def.pins[0];
    const pNeg = def.pins.find((p) => p.pinId === '-') ?? def.pins[1];
    return (
      <g>
        {pPos && (
          <path
            d={`M -9 -22 L -9 -31 L ${pPos.x} -31 L ${pPos.x} ${pPos.y}`}
            fill="none"
            stroke="#ef4444"
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {pNeg && (
          <path
            d={`M 9 -22 L 9 -31 L ${pNeg.x} -31 L ${pNeg.x} ${pNeg.y}`}
            fill="none"
            stroke="#94a3b8"
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {/* Top metallic snap terminals */}
        <rect x={-12} y={-25} width={6} height={4} rx={1} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.8} />
        <polygon points="6,-25 12,-25 13,-21 5,-21" fill="#94a3b8" stroke="#475569" strokeWidth={0.8} />
        {/* Classic Copper-Top / Black 9V 6F22 Can */}
        <rect x={-18} y={-21} width={36} height={50} rx={3.5} fill="#18181b" stroke="#52525b" strokeWidth={1.2} />
        <rect x={-18} y={-21} width={36} height={15} rx={3.5} fill="#b45309" />
        <rect x={-18} y={-10} width={36} height={3.5} fill="#d97706" />
        <text x={-9} y={-12} textAnchor="middle" fontSize="6.5" fontWeight="900" fill="#fef3c7" style={MONO}>+</text>
        <text x={9} y={-12} textAnchor="middle" fontSize="6.5" fontWeight="900" fill="#fef3c7" style={MONO}>−</text>
        <text x={0} y={8} textAnchor="middle" fontSize="8" fontWeight="900" fill="#facc15" style={MONO}>9V</text>
        <text x={0} y={19} textAnchor="middle" fontSize="5.8" fontWeight="700" fill="#94a3b8" style={MONO}>6F22</text>
      </g>
    );
  }

  // DC PSU / AC Function Source bench front-panel miniatures with bottom banana jacks
  if (kind === 'dc-psu' || kind === 'ac-source') {
    const isAc = kind === 'ac-source';
    const accent = isAc ? '#38bdf8' : '#34d399';
    const p1 = def.pins[0];
    const p2 = def.pins[1];
    return (
      <g>
        {p1 && p2 &&
          renderBottomLegs(18, [
            { pin: p1, bodyX: -12, color: '#ef4444', labelText: isAc ? 'L' : '+' },
            { pin: p2, bodyX: 12, color: '#94a3b8', labelText: isAc ? 'N' : '−' },
          ])}
        <rect x={-24} y={-24} width={48} height={42} rx={4.5} fill="#162032" stroke={accent} strokeWidth={1.4} />
        <rect x={-19} y={-19} width={38} height={16} rx={2} fill="#06101c" stroke="rgba(148,163,184,0.35)" strokeWidth={0.8} />
        <text x={0} y={-8.5} textAnchor="middle" fontSize="7.2" fontWeight="800" fill={accent} style={MONO}>
          {isAc ? 'AC ~' : 'DC PSU'}
        </text>
        <circle cx={-12} cy={10} r={4.2} fill="#dc2626" stroke="#fca5a5" strokeWidth={1} />
        <circle cx={12} cy={10} r={4.2} fill="#0f172a" stroke="#94a3b8" strokeWidth={1} />
        <circle cx={0} cy={10} r={3.4} fill="#334155" stroke={accent} strokeWidth={0.9} />
      </g>
    );
  }

  switch (kind) {
    case 'resistor': {
      const isPowerBrick = cid.includes('cement') || cid.includes('wirewound') || cid.includes('-5w');
      const isMetalFilm = cid.includes('metal') || cid.includes('1pct');
      const isSmd = cid.includes('smd');
      const bodyFill = isPowerBrick ? '#e2e8f0' : isSmd ? '#1e293b' : isMetalFilm ? '#3b82f6' : '#d6b482';
      const bodyStroke = isPowerBrick ? '#94a3b8' : isSmd ? '#94a3b8' : isMetalFilm ? '#1d4ed8' : '#926c3b';
      return (
        <g>
          <line x1={-20} y1={0} x2={-12} y2={0} stroke={leadCol} strokeWidth={2.1} strokeLinecap="round" />
          <line x1={12} y1={0} x2={20} y2={0} stroke={leadCol} strokeWidth={2.1} strokeLinecap="round" />
          <rect
            x={-12}
            y={isPowerBrick ? -6.5 : -5}
            width={24}
            height={isPowerBrick ? 13 : 10}
            rx={isPowerBrick || isSmd ? 1.5 : 3.8}
            fill={opts.burned ? '#27272a' : bodyFill}
            stroke={opts.burned ? '#ef4444' : bodyStroke}
            strokeWidth={1.1}
          />
          {!isPowerBrick && !isSmd && !opts.burned && (
            <>
              <rect x={-7.5} y={-4.8} width={2.4} height={9.6} fill="#991b1b" />
              <rect x={-3.2} y={-4.8} width={2.4} height={9.6} fill="#18181b" />
              <rect x={1.2} y={-4.8} width={2.4} height={9.6} fill="#dc2626" />
              <rect x={6.4} y={-4.8} width={2.0} height={9.6} fill="#d97706" />
            </>
          )}
          {isSmd && (
            <>
              <rect x={-12} y={-5} width={4} height={10} rx={1} fill="#cbd5e1" />
              <rect x={8} y={-5} width={4} height={10} rx={1} fill="#cbd5e1" />
            </>
          )}
        </g>
      );
    }

    case 'inductor': {
      // Axial green RF chokes keep horizontal left/right leads; radial drum & toroid inductors stand upright with BOTH legs at BOTTOM!
      const isAxialGreen = cid.includes('axial') || cid.includes('rf-choke');
      if (isAxialGreen) {
        return (
          <g>
            <line x1={-20} y1={0} x2={-12} y2={0} stroke={leadCol} strokeWidth={2.1} />
            <line x1={12} y1={0} x2={20} y2={0} stroke={leadCol} strokeWidth={2.1} />
            <rect x={-12} y={-5.2} width={24} height={10.4} rx={4} fill="#15803d" stroke="#166534" strokeWidth={1.1} />
            <rect x={-7} y={-5} width={2.3} height={10} fill="#78350f" />
            <rect x={-2.5} y={-5} width={2.3} height={10} fill="#18181b" />
            <rect x={2} y={-5} width={2.3} height={10} fill="#991b1b" />
            <rect x={6.5} y={-5} width={2} height={10} fill="#cbd5e1" />
          </g>
        );
      }
      const isToroid = cid.includes('toroid');
      const p1 = def.pins[0];
      const p2 = def.pins[1];
      return (
        <g>
          {p1 && p2 &&
            renderBottomLegs(4, [
              { pin: p1, bodyX: -7 },
              { pin: p2, bodyX: 7 },
            ])}
          {isToroid ? (
            <>
              <circle cx={0} cy={-9} r={12.5} fill="#334155" stroke="#94a3b8" strokeWidth={1.1} />
              <circle cx={0} cy={-9} r={5.4} fill={pal.fill} stroke="#64748b" strokeWidth={0.9} />
              {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                <line
                  key={deg}
                  x1={0}
                  y1={-15.2}
                  x2={0}
                  y2={-21.5}
                  stroke="#ea580c"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  transform={`rotate(${deg} 0 -9)`}
                />
              ))}
            </>
          ) : (
            <>
              {/* Upright sintered ferrite drum with top/bottom flanges & glossy copper windings */}
              <rect x={-12} y={-22} width={24} height={4.2} rx={2} fill="#475569" stroke="#94a3b8" strokeWidth={0.8} />
              <rect x={-10} y={-18} width={20} height={18} rx={1.2} fill="#ea580c" stroke="#c2410c" strokeWidth={0.9} />
              {[-15, -12, -9, -6, -3].map((cy) => (
                <line key={cy} x1={-9.4} y1={cy} x2={9.4} y2={cy} stroke="#fdba74" strokeWidth={1.15} opacity={0.82} />
              ))}
              <rect x={-12} y={0} width={24} height={4.2} rx={2} fill="#475569" stroke="#94a3b8" strokeWidth={0.8} />
            </>
          )}
        </g>
      );
    }

    case 'capacitor':
    case 'cap-trimmer': {
      const p1 = def.pins[0];
      const p2 = def.pins[1];
      const isFilmBox = cid.includes('film') || cid.includes('mkp') || cid.includes('poly');
      const isTrimmer = kind === 'cap-trimmer' || cid.includes('trimmer');
      return (
        <g>
          {p1 && p2 &&
            renderBottomLegs(3, [
              { pin: p1, bodyX: -7 },
              { pin: p2, bodyX: 7 },
            ])}
          {isTrimmer ? (
            <>
              <rect x={-11} y={-18} width={22} height={21} rx={3} fill="#2563eb" stroke="#93c5fd" strokeWidth={1.1} />
              <circle cx={0} cy={-7.5} r={6.2} fill="#e2e8f0" stroke="#64748b" strokeWidth={0.9} />
              <line x1={-4} y1={-7.5} x2={4} y2={-7.5} stroke="#334155" strokeWidth={1.6} strokeLinecap="round" />
            </>
          ) : isFilmBox ? (
            <>
              <rect x={-13} y={-18} width={26} height={21} rx={2} fill="#eab308" stroke="#a16207" strokeWidth={1.1} />
              <text x={0} y={-5.5} textAnchor="middle" fontSize="5.8" fontWeight="900" fill="#422006" style={MONO}>
                MKP
              </text>
            </>
          ) : (
            <>
              {/* Upright golden-amber radial ceramic disc capacitor with BOTH leads at bottom! */}
              <ellipse cx={0} cy={-8.5} rx={11.5} ry={11} fill="#eab308" stroke="#a16207" strokeWidth={1.25} />
              <ellipse cx={-3.5} cy={-12} rx={3.2} ry={2.6} fill="#fef08a" opacity={0.5} />
              <text x={0} y={-6} textAnchor="middle" fontSize="6" fontWeight="900" fill="#422006" style={MONO}>
                104
              </text>
            </>
          )}
        </g>
      );
    }

    case 'capacitor-polarized': {
      const p1 = def.pins[0];
      const p2 = def.pins[1];
      const isTantalum = cid.includes('tantalum');
      return (
        <g>
          {p1 && p2 &&
            renderBottomLegs(4, [
              { pin: p1, bodyX: -7, color: '#cbd5e1', labelText: '+' },
              { pin: p2, bodyX: 7, color: '#94a3b8', labelText: '−' },
            ])}
          {isTantalum ? (
            <>
              <ellipse cx={0} cy={-9} rx={11} ry={12.5} fill="#f59e0b" stroke="#b45309" strokeWidth={1.2} />
              <line x1={-6} y1={-16} x2={-6} y2={-2} stroke="#fef3c7" strokeWidth={2.2} />
              <text x={-6} y={-8} textAnchor="middle" fontSize="6.5" fontWeight="900" fill="#78350f" style={MONO}>+</text>
            </>
          ) : (
            <>
              {/* Upright cylindrical navy-blue radial electrolytic capacitor with BOTH legs exiting BOTTOM! */}
              <rect x={-12.5} y={-21} width={25} height={25} rx={3.2} fill="#1e3a8a" stroke="#60a5fa" strokeWidth={1.1} />
              {/* Shiny brushed-aluminum top cap */}
              <rect x={-12} y={-22.5} width={24} height={4.5} rx={2} fill="#cbd5e1" stroke="#94a3b8" strokeWidth={0.8} />
              {/* Classic silver cathode (−) stripe along right side */}
              <rect x={4.5} y={-18} width={7.2} height={21.5} rx={1} fill="#cbd5e1" opacity={0.92} />
              <text x={-4.5} y={-5} textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#fca5a5" style={MONO}>+</text>
              <text x={8.1} y={-5} textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#0f172a" style={MONO}>−</text>
            </>
          )}
        </g>
      );
    }

    case 'diode':
    case 'zener':
    case 'schottky':
    case 'diode-tvs':
    case 'diode-varactor': {
      const isGlass = kind === 'zener' || cid.includes('1n4148') || kind === 'diode-varactor';
      return (
        <g>
          <line x1={-20} y1={0} x2={-10} y2={0} stroke={leadCol} strokeWidth={2.0} />
          <line x1={10} y1={0} x2={20} y2={0} stroke={leadCol} strokeWidth={2.0} />
          <rect
            x={-10}
            y={-4.6}
            width={20}
            height={9.2}
            rx={2.2}
            fill={isGlass ? '#ea580c' : '#18181b'}
            stroke={isGlass ? '#fdba74' : '#64748b'}
            strokeWidth={1.1}
          />
          <rect
            x={4.4}
            y={-4.3}
            width={3.2}
            height={8.6}
            fill={isGlass ? '#18181b' : kind === 'schottky' ? '#facc15' : '#e2e8f0'}
          />
        </g>
      );
    }

    case 'led': {
      const ledHex = LED_HEX[opts.ledColor ?? 'red'] ?? '#ef4444';
      const glow = Math.max(0, Math.min(1, opts.ledBrightness ?? 0));
      const isLit = glow > 0.04;
      const p1 = def.pins[0];
      const p2 = def.pins[1];
      return (
        <g data-led-lit={isLit ? 'true' : 'false'}>
          {isLit && (
            <circle cx={0} cy={-10} r={14 + glow * 9} fill={ledHex} opacity={0.22 + glow * 0.36} pointerEvents="none" />
          )}
          {p1 && p2 &&
            renderBottomLegs(3, [
              { pin: p1, bodyX: -6, labelText: '+' },
              { pin: p2, bodyX: 6, labelText: '−' },
            ])}
          {/* Upright 5mm glossy LED dome with bottom collar flange & cathode flat side on right */}
          <path
            d="M -10 1 L -10 -11 A 10 10 0 0 1 10 -11 L 10 1 Z"
            fill={isLit ? ledHex : `${ledHex}77`}
            stroke={ledHex}
            strokeWidth={1.3}
          />
          <rect x={-12} y={0} width={22.5} height={3.6} rx={1.2} fill={isLit ? ledHex : `${ledHex}99`} stroke={ledHex} strokeWidth={0.9} />
          <ellipse cx={-3.5} cy={-13} rx={2.5} ry={3.4} fill="#ffffff" opacity={isLit ? 0.88 : 0.45} />
        </g>
      );
    }

    case 'led-rgb': {
      const pR = def.pins.find((p) => p.pinId === 'R');
      const pK = def.pins.find((p) => p.pinId === 'GND');
      const pG = def.pins.find((p) => p.pinId === 'G');
      const pB = def.pins.find((p) => p.pinId === 'B');
      const exits: Array<{ pin: SchematicPinSpec; bodyX: number; color?: string; labelText?: string }> = [];
      if (pR) exits.push({ pin: pR, bodyX: -11, color: '#f87171', labelText: 'R' });
      if (pK) exits.push({ pin: pK, bodyX: -3.5, color: '#cbd5e1', labelText: 'K' });
      if (pG) exits.push({ pin: pG, bodyX: 3.5, color: '#4ade80', labelText: 'G' });
      if (pB) exits.push({ pin: pB, bodyX: 11, color: '#60a5fa', labelText: 'B' });
      return (
        <g>
          {renderBottomLegs(3, exits)}
          {/* Upright 5mm translucent RGB LED dome with 4 downward legs (R, K, G, B) */}
          <path
            d="M -14 1 L -14 -12 A 14 14 0 0 1 14 -12 L 14 1 Z"
            fill="rgba(226, 232, 240, 0.2)"
            stroke="#cbd5e1"
            strokeWidth={1.3}
          />
          <rect x={-16.5} y={0} width={33} height={3.8} rx={1.4} fill="#334155" stroke="#94a3b8" strokeWidth={0.9} />
          {/* Internal R/G/B glowing micro-dies */}
          <circle cx={-5.5} cy={-8.5} r={2.5} fill="#ef4444" />
          <circle cx={0} cy={-12} r={2.5} fill="#22c55e" />
          <circle cx={5.5} cy={-8.5} r={2.5} fill="#3b82f6" />
          <ellipse cx={-5} cy={-17} rx={3} ry={2} fill="#ffffff" opacity={0.5} />
        </g>
      );
    }

    case 'bjt-npn':
    case 'bjt-pnp':
    case 'diode-tl431': {
      // Upright TO-92 semi-cylindrical epoxy package with ALL 3 LEADS AT BOTTOM (E-B-C or REF-A-K)
      const [p0, p1, p2] = def.pins;
      const exits: Array<{ pin: SchematicPinSpec; bodyX: number; labelText?: string }> = [];
      if (p0) exits.push({ pin: p0, bodyX: -9, labelText: p0.label });
      if (p1) exits.push({ pin: p1, bodyX: 0, labelText: p1.label });
      if (p2) exits.push({ pin: p2, bodyX: 9, labelText: p2.label });
      return (
        <g>
          {renderBottomLegs(2, exits)}
          {/* Upright TO-92 flat-front black resin body with rounded dome top */}
          <path
            d="M -14 2 L -14 -11 A 14 11 0 0 1 14 -11 L 14 2 Z"
            fill="#1e2430"
            stroke="#64748b"
            strokeWidth={1.3}
          />
          <rect x={-11} y={-11} width={22} height={11} rx={1.5} fill="#111620" stroke="#334155" strokeWidth={0.7} />
          <text x={0} y={-3.5} textAnchor="middle" fontSize="6.4" fontWeight="800" fill="#e2e8f0" style={MONO}>
            {kind === 'bjt-npn' ? 'NPN' : kind === 'bjt-pnp' ? 'PNP' : 'TL431'}
          </text>
        </g>
      );
    }

    case 'mosfet-n':
    case 'mosfet-p':
    case 'reg-lm7805':
    case 'scr-thyristor':
    case 'triac-power':
    case 'igbt-power': {
      // Authentic upright TO-220 Heatsink Package with ALL 3 LEADS AT BOTTOM!
      const [p0, p1, p2] = def.pins;
      const exits: Array<{ pin: SchematicPinSpec; bodyX: number; labelText?: string }> = [];
      if (p0) exits.push({ pin: p0, bodyX: -11, labelText: p0.label });
      if (p1) exits.push({ pin: p1, bodyX: 0, labelText: p1.label });
      if (p2) exits.push({ pin: p2, bodyX: 11, labelText: p2.label });
      const badge =
        kind === 'mosfet-n'
          ? 'N-MOS'
          : kind === 'mosfet-p'
            ? 'P-MOS'
            : kind === 'scr-thyristor'
              ? 'SCR'
              : kind === 'triac-power'
                ? 'TRIAC'
                : kind === 'igbt-power'
                  ? 'IGBT'
                  : cid.includes('7812')
                    ? '7812'
                    : cid.includes('317')
                      ? 'LM317'
                      : '7805';
      const accent =
        kind === 'reg-lm7805'
          ? '#34d399'
          : kind === 'mosfet-n' || kind === 'mosfet-p'
            ? '#38bdf8'
            : '#fbbf24';
      return (
        <g>
          {renderBottomLegs(12, exits)}
          {/* Metallic brushed-silver TO-220 heatsink tab with mounting hole on top */}
          <rect x={-18} y={-32} width={36} height={15} rx={2} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
          <circle cx={0} cy={-24.5} r={4.2} fill={pal.fill} stroke="#475569" strokeWidth={1.1} />
          {/* Matte-black TO-220 epoxy package */}
          <rect x={-18} y={-17} width={36} height={29} rx={2} fill="#181c24" stroke="#64748b" strokeWidth={1.25} />
          <line x1={-18} y1={-12} x2={18} y2={-12} stroke="#334155" strokeWidth={0.9} />
          <text x={0} y={1} textAnchor="middle" fontSize="7.4" fontWeight="900" fill={accent} style={MONO}>
            {badge}
          </text>
        </g>
      );
    }

    case 'potentiometer': {
      const w = opts.wiperPosition ?? 0.5;
      const deg = -135 + w * 270;
      const [p0, p1, p2] = def.pins;
      const exits: Array<{ pin: SchematicPinSpec; bodyX: number; labelText?: string }> = [];
      if (p0) exits.push({ pin: p0, bodyX: -9, labelText: p0.label });
      if (p1) exits.push({ pin: p1, bodyX: 0, labelText: p1.label });
      if (p2) exits.push({ pin: p2, bodyX: 9, labelText: p2.label });
      return (
        <g>
          {renderBottomLegs(4, exits)}
          <rect x={-15} y={-24} width={30} height={28} rx={4} fill="#1d4ed8" stroke="#60a5fa" strokeWidth={1.2} />
          <circle cx={0} cy={-10} r={9.5} fill="#e2e8f0" stroke="#64748b" strokeWidth={1} />
          <g transform={`translate(0, -10) rotate(${deg})`}>
            <line x1={0} y1={0} x2={0} y2={-7.5} stroke="#0f172a" strokeWidth={2.2} strokeLinecap="round" />
          </g>
        </g>
      );
    }

    case 'switch': {
      const closed = Boolean(opts.switchClosed);
      return (
        <g>
          {renderPinLeads()}
          <rect x={-11} y={-9} width={22} height={18} rx={2.5} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.1} />
          <circle cx={0} cy={0} r={5.4} fill={closed ? '#f59e0b' : '#1e293b'} stroke="#475569" strokeWidth={1} />
        </g>
      );
    }

    case 'switch-spdt': {
      const closed = Boolean(opts.switchClosed);
      const [p0, p1, p2] = def.pins;
      const exits: Array<{ pin: SchematicPinSpec; bodyX: number; labelText?: string }> = [];
      if (p0) exits.push({ pin: p0, bodyX: -9, labelText: p0.label });
      if (p1) exits.push({ pin: p1, bodyX: 0, labelText: 'C' });
      if (p2) exits.push({ pin: p2, bodyX: 9, labelText: p2.label });
      return (
        <g>
          {renderBottomLegs(3, exits)}
          <rect x={-15} y={-13} width={30} height={16} rx={2.5} fill="#334155" stroke="#94a3b8" strokeWidth={1.1} />
          <rect x={closed ? 2 : -10} y={-18} width={8} height={6} rx={1.5} fill="#18181b" stroke="#cbd5e1" strokeWidth={0.9} />
        </g>
      );
    }

    case 'sensor-ldr': {
      const [p1, p2] = def.pins;
      return (
        <g>
          {p1 && p2 &&
            renderBottomLegs(3, [
              { pin: p1, bodyX: -7 },
              { pin: p2, bodyX: 7 },
            ])}
          <circle cx={0} cy={-9} r={11.5} fill="#fde68a" stroke="#b45309" strokeWidth={1.25} />
          <path
            d="M -7 -13 Q 0 -11 7 -13 M -8 -9 Q 0 -7 8 -9 M -7 -5 Q 0 -3 7 -5"
            fill="none"
            stroke="#dc2626"
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        </g>
      );
    }

    case 'sensor-ntc': {
      const [p1, p2] = def.pins;
      return (
        <g>
          {p1 && p2 &&
            renderBottomLegs(3, [
              { pin: p1, bodyX: -6 },
              { pin: p2, bodyX: 6 },
            ])}
          <ellipse cx={0} cy={-9} rx={9.5} ry={10.5} fill="#1e3a8a" stroke="#60a5fa" strokeWidth={1.2} />
          <text x={0} y={-6.5} textAnchor="middle" fontSize="5.8" fontWeight="900" fill="#e2e8f0" style={MONO}>NTC</text>
        </g>
      );
    }

    case 'buzzer-5v': {
      const [p0, p1, p2] = def.pins;
      const exits: Array<{ pin: SchematicPinSpec; bodyX: number; labelText?: string }> = [];
      if (p0) exits.push({ pin: p0, bodyX: -9, labelText: '+' });
      if (p1) exits.push({ pin: p1, bodyX: 0, labelText: 'IO' });
      if (p2) exits.push({ pin: p2, bodyX: 9, labelText: '−' });
      return (
        <g>
          {renderBottomLegs(4, exits)}
          <circle cx={0} cy={-10} r={14} fill="#18181b" stroke="#64748b" strokeWidth={1.3} />
          <circle cx={0} cy={-10} r={4.2} fill="#090d16" stroke="#94a3b8" strokeWidth={1} />
          <text x={-7} y={-15} textAnchor="middle" fontSize="7" fontWeight="900" fill="#facc15" style={MONO}>+</text>
        </g>
      );
    }

    case 'opamp': {
      // Authentic DIP-8 Dual-In-Line Physical IC Chip (pin-1 notch on TOP, silver pins strictly on LEFT & RIGHT!)
      return (
        <g>
          {def.pins.map((p) => (
            <line
              key={`dip-${p.pinId}`}
              x1={p.x < 0 ? -24 : 24}
              y1={p.y}
              x2={p.x}
              y2={p.y}
              stroke={leadCol}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          ))}
          <rect x={-24} y={-30} width={48} height={60} rx={3.5} fill="#181c24" stroke="#64748b" strokeWidth={1.35} />
          {/* Half-moon DIP-8 orientation notch & Pin-1 dot */}
          <path d="M -6 -30 A 6 6 0 0 0 6 -30" fill="#0f172a" stroke="#94a3b8" strokeWidth={1.2} />
          <circle cx={-16} cy={-23} r={2} fill="#94a3b8" />
          {/* Crisp pin labels inside DIP-8 body */}
          {def.pins.map((p) => (
            <text
              key={`diplbl-${p.pinId}`}
              x={p.x < 0 ? -20 : 20}
              y={p.y + 2.2}
              textAnchor={p.x < 0 ? 'start' : 'end'}
              fontSize="5.6"
              fontWeight="800"
              fill={p.polarity === 'positive' ? '#f87171' : p.polarity === 'negative' ? '#60a5fa' : '#cbd5e1'}
              style={MONO}
            >
              {p.label}
            </text>
          ))}
          <text x={0} y={24} textAnchor="middle" fontSize="5.4" fontWeight="800" fill="#94a3b8" style={MONO}>
            DIP-8
          </text>
        </g>
      );
    }

    case 'transformer': {
      return (
        <g>
          {renderPinLeads()}
          <rect x={-22} y={-24} width={44} height={48} rx={3} fill="#94a3b8" stroke="#475569" strokeWidth={1.3} />
          <rect x={-14} y={-18} width={28} height={36} rx={2} fill="#eab308" stroke="#a16207" strokeWidth={1.1} />
          <line x1={0} y1={-18} x2={0} y2={18} stroke="#78350f" strokeWidth={1.2} strokeDasharray="3 2" />
          <text x={0} y={3} textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#422006" style={MONO}>
            XFMR
          </text>
        </g>
      );
    }

    case 'crystal-hc49s': {
      const [p1, p2] = def.pins;
      return (
        <g>
          {p1 && p2 &&
            renderBottomLegs(3, [
              { pin: p1, bodyX: -7 },
              { pin: p2, bodyX: 7 },
            ])}
          <rect x={-12} y={-16} width={24} height={19} rx={6} fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
          <text x={0} y={-4.5} textAnchor="middle" fontSize="5.8" fontWeight="900" fill="#0f172a" style={MONO}>
            XTAL
          </text>
        </g>
      );
    }

    default: {
      const bx = -(def.halfW - 14);
      const by = -(def.halfH - 5);
      const bw = Math.max(24, (def.halfW - 14) * 2);
      const bh = Math.max(20, (def.halfH - 5) * 2);
      const isPcbModule = cid.startsWith('arduino') || cid.startsWith('esp32') || cid.startsWith('sensor-') || cid.startsWith('module-') || cid.startsWith('display-');
      return (
        <g>
          {renderPinLeads()}
          <rect
            x={bx}
            y={by}
            width={bw}
            height={bh}
            rx={3.5}
            fill={isPcbModule ? '#0f3b5c' : '#181c24'}
            stroke={isPcbModule ? '#38bdf8' : '#64748b'}
            strokeWidth={1.35}
          />
          {!isPcbModule && (
            <>
              <path d={`M -5 ${by} A 5 5 0 0 0 5 ${by}`} fill="none" stroke="#94a3b8" strokeWidth={1.2} />
              <circle cx={bx + 7} cy={by + 7} r={1.8} fill="#94a3b8" />
            </>
          )}
          <text
            x={0}
            y={2.5}
            textAnchor="middle"
            fontSize="7"
            fontWeight="800"
            fill="#e2e8f0"
            style={MONO}
          >
            {opts.designator || 'IC'}
          </text>
        </g>
      );
    }
  }
}

export interface SchematicSymbolSvgProps {
  node: SchematicSymbolNode;
  theme: 'dark' | 'light';
  /** Display mode: standard IEEE schematic symbols OR colorful Physical-2D component views */
  visualMode?: 'ieee' | 'physical';
  selected: boolean;
  wireMode: boolean;
  probeMode?: 'voltage' | 'voltage-diff' | 'current' | 'power' | null;
  hoveredPinKey: string | null;
  activeWireStartKey: string | null;
  connectedPinKeys?: ReadonlySet<string>;
  ledBrightness?: number;
  sevenSegColor?: SevenSegColorId;
  burned?: boolean;
  isGhost?: boolean;
  /** True while this node's value is actively being edited in-place directly on canvas */
  isEditingValue?: boolean;
  /** True when ONLY this node's text label is selected independently (for Move/Delete) */
  labelSelected?: boolean;
  /** Pin-aware & wire-aware smart label placement computed in canvas context */
  labelPlacement?: SmartLabelPlacement;
  onPointerDownNode?: (e: React.PointerEvent<SVGGElement>, node: SchematicSymbolNode) => void;
  onPointerDownLabel?: (
    e: React.PointerEvent<SVGTextElement>,
    node: SchematicSymbolNode,
    basePlacement: SmartLabelPlacement
  ) => void;
  onContextMenuLabel?: (
    e: React.MouseEvent<SVGTextElement>,
    node: SchematicSymbolNode
  ) => void;
  onDoubleClickNode?: (e: React.MouseEvent<SVGGElement>, node: SchematicSymbolNode) => void;
  onDoubleClickValue?: (
    e: React.MouseEvent<SVGTextElement>,
    node: SchematicSymbolNode,
    labelWorldPos: { x: number; y: number; textAnchor?: 'start' | 'middle' | 'end' }
  ) => void;
  onContextMenuNode?: (e: React.MouseEvent<SVGGElement>, node: SchematicSymbolNode) => void;
  onClickPin?: (e: React.MouseEvent<SVGGElement>, node: SchematicSymbolNode, pin: SchematicPinSpec) => void;
  onHoverPin?: (pinKey: string | null, label?: string) => void;
  onHoverNode?: (node: SchematicSymbolNode | null) => void;
}

export const SchematicSymbolSvg: React.FC<SchematicSymbolSvgProps> = React.memo(
  ({
    node,
    theme,
    visualMode = 'ieee',
    selected,
    wireMode,
    probeMode = null,
    hoveredPinKey,
    activeWireStartKey,
    connectedPinKeys,
    ledBrightness = 0,
    sevenSegColor,
    burned = false,
    isGhost = false,
    isEditingValue = false,
    labelSelected = false,
    labelPlacement,
    onPointerDownNode,
    onPointerDownLabel,
    onContextMenuLabel,
    onDoubleClickNode,
    onDoubleClickValue,
    onContextMenuNode,
    onClickPin,
    onHoverPin,
    onHoverNode,
  }) => {
    const pal = SCHEMATIC_PALETTES[theme];
    const kind = resolveSchematicSymbolKind(node.catalogId);
    const def = getSchematicSymbolDef(node.catalogId, visualMode);

    const swapped = node.rotationDeg === 90 || node.rotationDeg === 270;
    const visHalfW = swapped ? def.halfH : def.halfW;
    const visHalfH = swapped ? def.halfW : def.halfH;

    const isGnd = kind === 'gnd';
    const isSource = kind === 'dc-psu' || kind === 'ac-source' || kind === 'dmm' || kind === 'battery-9v';
    const isProbe = kind === 'rigol-probe';
    const isClickableInstrument = isProbe || kind === 'dmm';

    // Pin-aware & wire-aware upright horizontal label placement + optional manual user drag offset
    const resolvedPlacement =
      labelPlacement ?? computeSmartLabelPlacement(node, def, [], [], visualMode);
    const labelX = resolvedPlacement.x + (node.labelOffset?.dx ?? 0);
    const labelY = resolvedPlacement.y + (node.labelOffset?.dy ?? 0);
    const labelAnchor = resolvedPlacement.textAnchor;

    return (
      <g
        transform={`translate(${node.x}, ${node.y})`}
        opacity={isGhost ? 0.62 : 1}
        style={{
          cursor: isGhost
            ? 'none'
            : wireMode || probeMode
              ? 'crosshair'
              : isClickableInstrument
                ? 'pointer'
                : 'grab',
        }}
        onPointerDown={onPointerDownNode ? (e) => onPointerDownNode(e, node) : undefined}
        onDoubleClick={onDoubleClickNode ? (e) => onDoubleClickNode(e, node) : undefined}
        onContextMenu={onContextMenuNode ? (e) => onContextMenuNode(e, node) : undefined}
        onMouseEnter={!isGhost && onHoverNode ? () => onHoverNode(node) : undefined}
        onMouseLeave={!isGhost && onHoverNode ? () => onHoverNode(null) : undefined}
        data-testid={isGhost ? undefined : `sch-node-${node.id}`}
        data-designator={node.designator}
        data-catalog-id={node.catalogId}
        data-instrument={isProbe ? 'scope' : kind === 'dmm' ? 'dmm' : undefined}
      >
        {/* Selection halo */}
        {selected && !isGhost && (
          <rect
            x={-(visHalfW + 5)}
            y={-(visHalfH + 5)}
            width={(visHalfW + 5) * 2}
            height={(visHalfH + 5) * 2}
            rx={6}
            fill="rgba(56, 189, 248, 0.08)"
            stroke={pal.selectedGlow}
            strokeWidth={1.35}
            strokeDasharray="4 3"
            pointerEvents="none"
          />
        )}

        {/* Transparent hit target inside symbol bounds */}
        <rect
          x={-visHalfW}
          y={-visHalfH}
          width={visHalfW * 2}
          height={visHalfH * 2}
          fill="transparent"
        />

        {/* Rotated + Optional Horizontally Mirrored IEEE/IEC or Physical-2D geometry */}
        <g
          transform={
            `${node.rotationDeg ? `rotate(${node.rotationDeg}) ` : ''}${node.mirrored ? 'scale(-1, 1)' : ''}`.trim() ||
            undefined
          }
          data-visual-mode={visualMode}
        >
          {(visualMode === 'physical' ? renderPhysicalSymbolGeometry : renderSymbolGeometry)(kind, def, pal, {
            ledColor: node.ledColor,
            ledBrightness,
            sevenSegColor:
              sevenSegColor ??
              (typeof node.iotConfig?.sevenSegColor === 'string'
                ? (node.iotConfig.sevenSegColor as SevenSegColorId)
                : undefined),
            switchClosed: node.switchClosed,
            wiperPosition: node.wiperPosition,
            designator: node.designator,
            catalogId: node.catalogId,
            value: node.value,
            burned,
          })}

          {/* Uniform tiny pin terminal dots on EVERY lead tip (filled emerald when connected, hollow muted when open) + magnetic snap crosshair on hover/wiring */}
          {!isGhost &&
            def.pins.map((pin) => {
              const pKey = makeSchematicPinKey(node.id, pin.pinId);
              const isHover = hoveredPinKey === pKey;
              const isStart = activeWireStartKey === pKey;
              const isConnected = Boolean(connectedPinKeys?.has(pKey));
              const showSnap = isStart || (isHover && (wireMode || Boolean(probeMode)));
              const snapColor = isStart
                ? pal.amber
                : probeMode === 'voltage'
                  ? '#facc15'
                  : probeMode === 'voltage-diff'
                    ? '#38bdf8'
                    : pal.emerald;
              return (
                <g
                  key={pin.pinId}
                  transform={`translate(${pin.x}, ${pin.y})`}
                  style={{ cursor: 'crosshair' }}
                  onPointerDown={(e) => {
                    if (probeMode) e.stopPropagation();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onClickPin?.(e, node, pin);
                  }}
                  onMouseEnter={() => onHoverPin?.(pKey, `${node.designator}.${pin.label}`)}
                  onMouseLeave={() => onHoverPin?.(null)}
                  data-testid={`sch-pin-${node.id}-${pin.pinId}`}
                >
                  <rect x={-10} y={-10} width={20} height={20} fill="transparent" />
                  {isConnected ? (
                    <circle
                      cx={0}
                      cy={0}
                      r={2.5}
                      fill={pal.emerald}
                      stroke={pal.fill}
                      strokeWidth={0.85}
                      pointerEvents="none"
                      data-testid="sch-pin-dot"
                      data-connected="true"
                    />
                  ) : (
                    <circle
                      cx={0}
                      cy={0}
                      r={2.4}
                      fill={pal.fill}
                      stroke={pal.inkMuted}
                      strokeWidth={1.1}
                      pointerEvents="none"
                      data-testid="sch-pin-dot"
                      data-connected="false"
                    />
                  )}
                  {showSnap && (
                    <g pointerEvents="none">
                      <rect
                        x={-4}
                        y={-4}
                        width={8}
                        height={8}
                        rx={1.5}
                        fill="none"
                        stroke={snapColor}
                        strokeWidth={1.4}
                      />
                      <path
                        d="M -6.5 0 L 6.5 0 M 0 -6.5 L 0 6.5"
                        stroke={snapColor}
                        strokeWidth={1}
                        opacity={0.8}
                      />
                    </g>
                  )}
                </g>
              );
            })}
        </g>

        {/* Sleek upright horizontal Pin-Aware & Wire-Aware engineering label (`R₁ = 1 kΩ`) — independently selectable, draggable, movable & deletable! */}
        {!isGnd && !isProbe && !isEditingValue && !node.labelHidden && (() => {
          const fullText = node.value ? `${node.designator} = ${node.value}` : node.designator;
          const approxW = Math.max(24, fullText.length * 5.8 + 8);
          const rectX =
            labelAnchor === 'start'
              ? labelX - 4
              : labelAnchor === 'end'
                ? labelX - approxW + 4
                : labelX - approxW / 2;
          return (
            <g>
              {labelSelected && !isGhost && (
                <rect
                  x={rectX}
                  y={labelY - 10.5}
                  width={approxW}
                  height={14}
                  rx={3}
                  fill="rgba(56, 189, 248, 0.14)"
                  stroke={pal.selectedGlow}
                  strokeWidth={0.95}
                  strokeDasharray="3 2"
                  pointerEvents="none"
                  data-testid={`sch-label-sel-${node.id}`}
                />
              )}
              <text
                x={labelX}
                y={labelY}
                textAnchor={labelAnchor}
                fontSize="9.5"
                fontWeight="700"
                fill={labelSelected ? pal.selectedGlow : pal.ink}
                stroke={pal.fill}
                strokeWidth={3.2}
                strokeLinejoin="round"
                style={{
                  ...MONO,
                  paintOrder: 'stroke',
                  cursor: !isGhost && !wireMode && !probeMode
                    ? !isClickableInstrument
                      ? 'grab'
                      : 'pointer'
                    : undefined,
                }}
                pointerEvents={isGhost ? 'none' : 'all'}
                onPointerDown={
                  !isGhost && onPointerDownLabel && !wireMode && !probeMode
                    ? (e) => {
                        if (e.button === 0) {
                          onPointerDownLabel(e, node, resolvedPlacement);
                        }
                      }
                    : undefined
                }
                onContextMenu={
                  !isGhost && onContextMenuLabel
                    ? (e) => {
                        e.stopPropagation();
                        onContextMenuLabel(e, node);
                      }
                    : undefined
                }
                onDoubleClick={
                  !isGhost && onDoubleClickValue
                    ? (e) => {
                        e.stopPropagation();
                        onDoubleClickValue(e, node, {
                          x: node.x + labelX,
                          y: node.y + labelY,
                          textAnchor: labelAnchor,
                        });
                      }
                    : undefined
                }
                data-testid={`sch-label-${node.id}`}
                data-label-side={resolvedPlacement.side}
                data-label-offset={node.labelOffset ? 'custom' : 'auto'}
                data-label-selected={labelSelected ? 'true' : undefined}
              >
                {formatSchematicDesignator(node.designator)}
                {node.value ? (
                  <>
                    <tspan fill={pal.inkMuted} fontWeight="600">
                      {' = '}
                    </tspan>
                    <tspan fill={isSource ? pal.emerald : pal.accent} fontWeight="600">
                      {node.value}
                    </tspan>
                  </>
                ) : null}
              </text>
            </g>
          );
        })()}
      </g>
    );
  }
);

/** Miniature crisp IEEE symbol icon for the left CAD palette dock */
export const SchematicPaletteIcon: React.FC<{
  catalogId: string;
  theme: 'dark' | 'light';
  ledColor?: string;
}> = React.memo(({ catalogId, theme, ledColor }) => {
  const pal = SCHEMATIC_PALETTES[theme];
  const kind = resolveSchematicSymbolKind(catalogId);
  const def = getSchematicSymbolDef(catalogId);
  const vw = Math.max(def.halfW * 2 + 14, 56);
  const vh = Math.max(def.halfH * 2 + 14, 38);

  return (
    <svg
      viewBox={`${-vw / 2} ${-vh / 2} ${vw} ${vh}`}
      width={36}
      height={24}
      className="eng-ltr"
      direction="ltr"
      style={{ direction: 'ltr', unicodeBidi: 'isolate', flexShrink: 0 }}
      aria-hidden="true"
    >
      {renderSymbolGeometry(kind, def, pal, { ledColor, ledBrightness: 0.45, catalogId })}
    </svg>
  );
});
