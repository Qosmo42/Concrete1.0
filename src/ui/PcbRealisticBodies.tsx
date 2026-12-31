/**
 * CircuitLoft — Live Digital Lab Board 2D Physical PCB Renderer (ENIG Green FR-4 Style)
 *
 * Pure-SVG realistic top-down 2D PCB bodies, signal-role live trace palette, perimeter stitching vias,
 * and live animated 7-segment / LED / logic IC visual overlays for `PcbCanvas2D` (`visualMode === 'lab-board'`).
 * Zero Three.js or DOM dependencies — 100% unit-testable and hardware-accelerated SVG!
 */

import React from 'react';
import type { LiveSimulationResult, SevenSegColorId } from '../core/contracts';
import type { PcbFootprint, PcbTraceSegment } from '../core/pcb';
import { isPowerNetId } from '../core/pcb';

const MONO_LAB: React.CSSProperties = {
  fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace",
  direction: 'ltr',
  unicodeBidi: 'isolate',
};

export type LabBoardNetRole = 'power' | 'gnd' | 'signal-high' | 'signal-low' | 'signal-idle';

export interface LabBoardTraceStyle {
  role: LabBoardNetRole;
  stroke: string;
  glow: string | null;
  opacity: number;
}

const SEVEN_SEG_COLOR_HEX: Record<SevenSegColorId, { lit: string; glow: string }> = {
  cyan: { lit: '#22d3ee', glow: '#38bdf8' },
  red: { lit: '#ff3b4e', glow: '#f43f5e' },
  green: { lit: '#22c55e', glow: '#4ade80' },
  blue: { lit: '#38bdf8', glow: '#60a5fa' },
  amber: { lit: '#f59e0b', glow: '#fbbf24' },
  white: { lit: '#f8fafc', glow: '#cbd5e1' },
};

const IC_SUBTITLE_MAP: Record<string, string> = {
  'ic-74hc08': 'QUAD AND',
  'ic-74hc32': 'QUAD OR',
  'ic-74hc04': 'HEX INVERTER',
  'ic-74hc00': 'QUAD NAND',
  'ic-74hc02': 'QUAD NOR',
  'ic-74hc86': 'QUAD XOR',
  'ic-74hc266': 'QUAD XNOR',
  'ic-74hc74': 'DUAL D-FF',
  'ic-74hc90': 'BCD COUNTER',
  'ic-74hc595': '8-BIT SHIFT REG',
  'ic-74hc151': '8:1 MULTIPLEXER',
  'ic-74hc138': '3:8 DECODER',
  'ic-74hc245': 'OCTAL BUS XCVR',
  'ic-cd4511': 'BCD LATCH / DECODER',
  'ic-cd4026': 'DECADE 7-SEG CNT',
  'ic-ne555': 'PRECISION TIMER',
  'ic-lm741': 'OP-AMP',
  'ic-lm358': 'DUAL OP-AMP',
  'ic-tl072': 'JFET OP-AMP',
  'ic-lm393': 'DUAL COMPARATOR',
  'ic-ina128': 'INSTR AMP',
  'ic-l293d': 'QUAD HALF-H DRV',
  'ic-sa612': 'RF MIXER / OSC',
  'arduino-uno-r3': 'ATMEGA328P MCU',
  'esp32-devkit-v1': 'ESP32-WROOM MCU',
};

/** Classify whether a PCB net is ground (`GND`, `VSS`, `0V`, `COM`, etc.) */
export function isGndNetName(netId: string | null | undefined, gndNetId?: string | null): boolean {
  if (!netId) return false;
  if (gndNetId && netId === gndNetId) return true;
  return /^(gnd|vss|0v|com|agnd|dgnd|pgnd|neg|minus|gnd_.*)$/i.test(netId.trim());
}

/** Classify live signal-role trace colors for the ENIG Digital Lab Board view */
export function classifyLabBoardNetRole(
  netId: string | null | undefined,
  gndNetId: string | null | undefined,
  netVoltageV?: number,
  isPowerFlag?: boolean
): LabBoardTraceStyle {
  if (isGndNetName(netId, gndNetId)) {
    return {
      role: 'gnd',
      stroke: '#3b82f6',
      glow: null,
      opacity: 0.94,
    };
  }
  if (isPowerFlag || (netId && isPowerNetId(netId, gndNetId ?? null))) {
    return {
      role: 'power',
      stroke: '#e14b6a',
      glow: typeof netVoltageV === 'number' && Math.abs(netVoltageV) >= 1.5 ? '#fb7185' : null,
      opacity: 0.96,
    };
  }
  if (typeof netVoltageV === 'number' && Number.isFinite(netVoltageV)) {
    if (netVoltageV >= 2.0) {
      return {
        role: 'signal-high',
        stroke: '#22d3ee',
        glow: '#38bdf8',
        opacity: 0.98,
      };
    }
    return {
      role: 'signal-low',
      stroke: '#257996',
      glow: null,
      opacity: 0.88,
    };
  }
  return {
    role: 'signal-idle',
    stroke: '#24c4da',
    glow: null,
    opacity: 0.94,
  };
}

/** Parse resistance strings like `330 Ω`, `1 kΩ`, `4.7k`, `10kΩ`, `220` into authentic 3-digit SMD EIA code (`331`, `102`, `472`, `103`, `221`) */
export function formatSmdResistorCode(value: string): string {
  const cleaned = (value || '')
    .trim()
    .replace(/Ω|ohm|ohms|\s+/gi, '')
    .replace(',', '.');
  if (!cleaned) return '102';

  const match = cleaned.match(/^(\d+(?:\.\d+)?)([kKmMrR]?)$/);
  if (!match) {
    return cleaned.slice(0, 4).toUpperCase();
  }
  const num = parseFloat(match[1]);
  if (!Number.isFinite(num) || num <= 0) return '000';
  const unit = match[2].toLowerCase();
  let ohms = num;
  if (unit === 'k') ohms *= 1_000;
  else if (unit === 'm') ohms *= 1_000_000;

  if (ohms < 10) {
    const rounded = Math.round(ohms * 10) / 10;
    return `${rounded}`.replace('.', 'R');
  }
  const exp = Math.floor(Math.log10(ohms)) - 1;
  const sig = Math.round(ohms / Math.pow(10, Math.max(0, exp)));
  if (sig >= 100) {
    return `${Math.round(sig / 10)}${Math.max(0, exp + 1)}`;
  }
  return `${sig}${Math.max(0, exp)}`;
}

export interface StitchViaPos {
  x: number;
  y: number;
}

/** Generate clean evenly-spaced perimeter gold stitching vias along top & bottom board margins, avoiding all pads/footprints/traces */
export function computePerimeterStitchVias(
  widthMm: number,
  heightMm: number,
  footprints: ReadonlyArray<PcbFootprint>,
  mountingHolesMm: ReadonlyArray<{ x: number; y: number; drillMm: number }>,
  traces: ReadonlyArray<PcbTraceSegment>
): StitchViaPos[] {
  if (widthMm < 24 || heightMm < 18) return [];
  const marginY = 2.6;
  const startX = Math.min(widthMm * 0.2, 13);
  const endX = Math.max(widthMm - startX, startX);
  const spanX = endX - startX;
  if (spanX < 10) return [];

  const count = Math.max(3, Math.min(7, Math.round(spanX / 12.5) + 1));
  const stepX = count > 1 ? spanX / (count - 1) : 0;
  const candidates: StitchViaPos[] = [];

  for (let i = 0; i < count; i++) {
    const x = startX + i * stepX;
    candidates.push({ x, y: marginY });
    candidates.push({ x, y: heightMm - marginY });
  }

  return candidates.filter((pt) => {
    for (const mh of mountingHolesMm) {
      if (Math.hypot(pt.x - mh.x, pt.y - mh.y) < mh.drillMm + 2.6) return false;
    }
    for (const fp of footprints) {
      const isRot90 = fp.rotationDeg === 90 || fp.rotationDeg === 270;
      const hw = (isRot90 ? fp.heightMm : fp.widthMm) / 2 + 1.4;
      const hh = (isRot90 ? fp.widthMm : fp.heightMm) / 2 + 1.4;
      if (Math.abs(pt.x - fp.xMm) <= hw && Math.abs(pt.y - fp.yMm) <= hh) return false;
    }
    for (const tr of traces) {
      const minX = Math.min(tr.x1, tr.x2) - 1.5;
      const maxX = Math.max(tr.x1, tr.x2) + 1.5;
      const minY = Math.min(tr.y1, tr.y2) - 1.5;
      const maxY = Math.max(tr.y1, tr.y2) + 1.5;
      if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) {
        const dx = tr.x2 - tr.x1;
        const dy = tr.y2 - tr.y1;
        const lenSq = dx * dx + dy * dy;
        const t =
          lenSq > 1e-6
            ? Math.max(0, Math.min(1, ((pt.x - tr.x1) * dx + (pt.y - tr.y1) * dy) / lenSq))
            : 0;
        const dist = Math.hypot(pt.x - (tr.x1 + t * dx), pt.y - (tr.y1 + t * dy));
        if (dist < 1.5) return false;
      }
    }
    return true;
  });
}

/** Build authentic beveled 7-segment polygon points inside a local box of width `w`, height `h` */
function buildSevenSegPolygons(w: number, h: number): Record<'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g', string> {
  const t = Math.min(w * 0.19, h * 0.105); // segment stroke thickness
  const ht = t * 0.5;
  const g = t * 0.24; // inter-segment miter gap
  const left = -w / 2;
  const right = w / 2;
  const top = -h / 2;
  const bot = h / 2;
  const mid = 0;

  const hSeg = (y: number): string =>
    [
      `${(left + ht + g).toFixed(2)},${y.toFixed(2)}`,
      `${(left + t + g).toFixed(2)},${(y - ht).toFixed(2)}`,
      `${(right - t - g).toFixed(2)},${(y - ht).toFixed(2)}`,
      `${(right - ht - g).toFixed(2)},${y.toFixed(2)}`,
      `${(right - t - g).toFixed(2)},${(y + ht).toFixed(2)}`,
      `${(left + t + g).toFixed(2)},${(y + ht).toFixed(2)}`,
    ].join(' ');

  const vSeg = (x: number, y1: number, y2: number): string =>
    [
      `${x.toFixed(2)},${(y1 + ht + g).toFixed(2)}`,
      `${(x + ht).toFixed(2)},${(y1 + t + g).toFixed(2)}`,
      `${(x + ht).toFixed(2)},${(y2 - t - g).toFixed(2)}`,
      `${x.toFixed(2)},${(y2 - ht - g).toFixed(2)}`,
      `${(x - ht).toFixed(2)},${(y2 - t - g).toFixed(2)}`,
      `${(x - ht).toFixed(2)},${(y1 + t + g).toFixed(2)}`,
    ].join(' ');

  return {
    a: hSeg(top + ht),
    d: hSeg(bot - ht),
    g: hSeg(mid),
    f: vSeg(left + ht, top + ht, mid),
    b: vSeg(right - ht, top + ht, mid),
    e: vSeg(left + ht, mid, bot - ht),
    c: vSeg(right - ht, mid, bot - ht),
  };
}

function resolveLedTintHex(catalogId: string, rgbHex?: string): { on: string; off: string; glow: string } {
  if (rgbHex) return { on: rgbHex, off: '#263240', glow: rgbHex };
  if (catalogId.includes('green')) return { on: '#22c55e', off: '#153a28', glow: '#4ade80' };
  if (catalogId.includes('blue')) return { on: '#38bdf8', off: '#172e45', glow: '#60a5fa' };
  if (catalogId.includes('yellow')) return { on: '#facc15', off: '#3d3514', glow: '#fde047' };
  if (catalogId.includes('white')) return { on: '#f8fafc', off: '#334155', glow: '#e2e8f0' };
  return { on: '#ef4444', off: '#3f1a1f', glow: '#fb7185' };
}

export interface PcbRealisticBodyProps {
  fp: PcbFootprint;
  simResult?: LiveSimulationResult | null;
  isSelected?: boolean;
}

export const PcbRealisticBody: React.FC<PcbRealisticBodyProps> = React.memo(
  ({ fp, simResult, isSelected = false }) => {
    const cid = (fp.catalogId || '').toLowerCase();
    const pkg = (fp.packageName || '').toUpperCase();
    const halfW = fp.widthMm / 2;
    const halfH = fp.heightMm / 2;
    // Counter-rotate inner text when footprint is rotated 180° so markings never read upside down
    const textFlip = fp.rotationDeg === 180 ? 'rotate(180)' : undefined;

    // 1. LIVE 7-SEGMENT DISPLAY (DS1 · 5161AS / BCD4) — Matches right-hand glowing cyan digit in reference!
    if (cid.startsWith('display-7seg')) {
      const segState = simResult?.sevenSegStates?.[fp.sourceComponentId];
      const colorKey: SevenSegColorId = segState?.ledColor ?? 'cyan';
      const palette = SEVEN_SEG_COLOR_HEX[colorKey] ?? SEVEN_SEG_COLOR_HEX.cyan;
      const bodyW = Math.max(8.5, fp.widthMm - 0.6);
      const maxPadY = fp.pads.reduce((acc, p) => Math.max(acc, Math.abs(p.localYMm)), 7.62);
      const bodyH = Math.max(10.5, Math.min(fp.heightMm - 2.6, maxPadY * 2 - 2.1));
      const digitW = bodyW * 0.56;
      const digitH = bodyH * 0.66;
      const polys = buildSevenSegPolygons(digitW, digitH);
      const offFill = '#182532';

      const segIntensity = (key: 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'dp'): number => {
        if (segState) return segState[key] ?? 0;
        // When unsimulated/static on a digital lab board, keep all segments cleanly visible as dim-off dark glass
        return 0;
      };

      const dpOn = segIntensity('dp') > 0.25;
      const digitOffY = -bodyH * 0.06;

      return (
        <g pointerEvents="none" data-testid={`pcb-real-7seg-${fp.designator}`}>
          {/* Matte black recessed LED display housing with crisp white silkscreen rim */}
          <rect
            x={-bodyW / 2}
            y={-bodyH / 2}
            width={bodyW}
            height={bodyH}
            rx={0.75}
            fill="#0a1118"
            stroke={isSelected ? '#38bdf8' : '#cbd5e1'}
            strokeWidth={isSelected ? 0.34 : 0.22}
          />
          <rect
            x={-bodyW / 2 + 0.5}
            y={-bodyH / 2 + 0.5}
            width={bodyW - 1.0}
            height={bodyH - 1.0}
            rx={0.45}
            fill="#070d14"
            stroke="rgba(148, 163, 184, 0.16)"
            strokeWidth={0.12}
          />
          {/* 7 Beveled Hexagonal Segments + Decimal Point */}
          <g transform={`translate(-0.35, ${digitOffY.toFixed(2)}) ${textFlip ?? ''}`}>
            {(['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const).map((k) => {
              const level = segIntensity(k);
              const isLit = level > 0.2;
              return (
                <g key={k}>
                  {isLit && (
                    <polygon
                      points={polys[k]}
                      fill={palette.glow}
                      stroke={palette.glow}
                      strokeWidth={0.52}
                      strokeLinejoin="round"
                      opacity={Math.min(0.45, level * 0.42)}
                    />
                  )}
                  <polygon
                    points={polys[k]}
                    fill={isLit ? palette.lit : offFill}
                    opacity={isLit ? Math.max(0.7, Math.min(1, level)) : 0.92}
                  />
                </g>
              );
            })}
            {/* Decimal Point */}
            <circle
              cx={digitW * 0.5 + 1.0}
              cy={digitH * 0.5 - 0.55}
              r={0.55}
              fill={dpOn ? palette.lit : offFill}
              stroke={dpOn ? palette.glow : 'none'}
              strokeWidth={dpOn ? 0.35 : 0}
            />
          </g>
          {/* Crisp bottom silkscreen legend inside housing (`DS1 · 5161AS`) */}
          <text
            x={0}
            y={bodyH / 2 - 1.05}
            textAnchor="middle"
            fontSize={1.32}
            fontWeight={800}
            fill="#cbd5e1"
            style={MONO_LAB}
            transform={textFlip ? `rotate(180, 0, ${(bodyH / 2 - 1.05).toFixed(2)})` : undefined}
          >
            {fp.designator} · {fp.partNumber.slice(0, 8)}
          </text>
        </g>
      );
    }

    // 2. DIP ICs (74HC08, CD4511BE, 74HC90, NE555, LM358, ATmega328P, etc.) — Signature Dark Epoxy Package!
    if (
      pkg.startsWith('DIP-') &&
      !pkg.includes('BRIDGE') &&
      !cid.startsWith('sw-') &&
      fp.pads.length >= 6
    ) {
      const maxPadX = fp.pads.reduce((acc, p) => Math.max(acc, Math.abs(p.localXMm)), halfW - 1.2);
      const maxPadY = fp.pads.reduce((acc, p) => Math.max(acc, Math.abs(p.localYMm)), halfH - 1.2);
      const bodyHalfX = Math.max(3.4, maxPadX + 1.05);
      const bodyHalfY = Math.max(2.3, maxPadY - 1.02);
      const notchR = Math.min(1.25, bodyHalfY * 0.38);
      const icLogic = simResult?.icLogicStates?.[fp.sourceComponentId];
      const subtitle =
        IC_SUBTITLE_MAP[cid] ??
        (fp.value && fp.value !== fp.partNumber ? fp.value.toUpperCase().slice(0, 18) : fp.packageName);
      const pinCount = fp.pads.length;
      const halfPins = Math.floor(pinCount / 2);

      return (
        <g pointerEvents="none" data-testid={`pcb-real-dip-${fp.designator}`}>
          {/* Matte Charcoal Epoxy DIP Package */}
          <rect
            x={-bodyHalfX}
            y={-bodyHalfY}
            width={bodyHalfX * 2}
            height={bodyHalfY * 2}
            rx={0.55}
            fill="#141e27"
            stroke={isSelected ? '#38bdf8' : '#d8e3ec'}
            strokeWidth={isSelected ? 0.32 : 0.22}
          />
          {/* Subtle top specular bevel */}
          <rect
            x={-bodyHalfX + 0.35}
            y={-bodyHalfY + 0.35}
            width={Math.max(1, bodyHalfX * 2 - 0.7)}
            height={Math.max(0.8, bodyHalfY * 2 - 0.7)}
            rx={0.35}
            fill="none"
            stroke="rgba(226, 232, 240, 0.14)"
            strokeWidth={0.14}
          />
          {/* Classic Pin-1 Semicircular U-Notch on Left Edge */}
          <path
            d={`M ${(-bodyHalfX).toFixed(2)} ${(-notchR).toFixed(2)} A ${notchR.toFixed(2)} ${notchR.toFixed(2)} 0 0 1 ${(-bodyHalfX).toFixed(2)} ${notchR.toFixed(2)}`}
            fill="#0b2a1f"
            stroke="#d8e3ec"
            strokeWidth={0.22}
          />
          {/* Pin-1 Indicator White Dot */}
          <circle
            cx={-bodyHalfX + 1.35}
            cy={bodyHalfY - 1.05}
            r={0.38}
            fill="#e2e8f0"
          />
          {/* Corner Pin Numbers (1, N/2, N) */}
          {bodyHalfY >= 2.4 && (
            <>
              <text
                x={-bodyHalfX + 2.1}
                y={bodyHalfY - 0.7}
                fontSize={1.0}
                fontWeight={700}
                fill="#94a3b8"
                style={MONO_LAB}
              >
                1
              </text>
              <text
                x={bodyHalfX - 0.85}
                y={bodyHalfY - 0.7}
                textAnchor="end"
                fontSize={1.0}
                fontWeight={700}
                fill="#94a3b8"
                style={MONO_LAB}
              >
                {halfPins}
              </text>
              <text
                x={-bodyHalfX + 1.5}
                y={-bodyHalfY + 1.4}
                fontSize={1.0}
                fontWeight={700}
                fill="#94a3b8"
                style={MONO_LAB}
              >
                {pinCount}
              </text>
            </>
          )}
          {/* Crisp Centered MPN + Subtitle (`74HC08` / `U2 · QUAD AND`) */}
          <g transform={textFlip}>
            <text
              x={0.4}
              y={-0.2}
              textAnchor="middle"
              fontSize={Math.min(2.2, Math.max(1.45, bodyHalfX * 0.24))}
              fontWeight={800}
              fill="#f1f5f9"
              style={MONO_LAB}
            >
              {fp.partNumber.replace(/-DIP\d+$/i, '').slice(0, 11)}
            </text>
            <text
              x={0.4}
              y={1.55}
              textAnchor="middle"
              fontSize={Math.min(1.15, Math.max(0.85, bodyHalfX * 0.13))}
              fontWeight={700}
              fill={icLogic?.powered ? '#38bdf8' : '#7ea8c4'}
              style={MONO_LAB}
            >
              {fp.designator} · {subtitle}
            </text>
          </g>
        </g>
      );
    }

    // 3. RESISTORS (SMD / Axial / Cement Power / SIP Array)
    if (cid.startsWith('res-')) {
      if (cid.includes('array') || fp.pads.length > 2) {
        const barW = Math.max(4, fp.widthMm - 0.8);
        const barH = Math.max(2.1, fp.heightMm * 0.62);
        return (
          <g pointerEvents="none" data-testid={`pcb-real-res-array-${fp.designator}`}>
            <rect
              x={-barW / 2}
              y={-barH / 2}
              width={barW}
              height={barH}
              rx={0.45}
              fill="#19232e"
              stroke={isSelected ? '#38bdf8' : '#cbd5e1'}
              strokeWidth={0.2}
            />
            <circle cx={-barW / 2 + 1.0} cy={0} r={0.35} fill="#fbbf24" />
            <text
              x={0.5}
              y={0.45}
              textAnchor="middle"
              fontSize={1.25}
              fontWeight={800}
              fill="#f1f5f9"
              style={MONO_LAB}
              transform={textFlip}
            >
              {formatSmdResistorCode(fp.value)}G
            </text>
          </g>
        );
      }

      const isCementPower = cid.includes('cement') || cid.includes('shunt');
      const code = formatSmdResistorCode(fp.value);
      const padSpan =
        fp.pads.length === 2
          ? Math.hypot(
              fp.pads[1].localXMm - fp.pads[0].localXMm,
              fp.pads[1].localYMm - fp.pads[0].localYMm
            )
          : fp.widthMm;
      const bodyW = Math.max(3.0, Math.min(fp.widthMm - 2.4, padSpan - 1.9));
      const bodyH = isCementPower ? Math.max(3.6, fp.heightMm * 0.72) : Math.max(1.7, Math.min(2.5, fp.heightMm * 0.68));
      const capW = Math.min(0.85, bodyW * 0.22);

      return (
        <g pointerEvents="none" data-testid={`pcb-real-res-${fp.designator}`}>
          {/* Lead wire stubs connecting ENIG pads into resistor body */}
          {fp.pads.length === 2 && (
            <line
              x1={fp.pads[0].localXMm}
              y1={fp.pads[0].localYMm}
              x2={fp.pads[1].localXMm}
              y2={fp.pads[1].localYMm}
              stroke="#cbd5e1"
              strokeWidth={0.45}
            />
          )}
          {/* Metallic Gold/Silver End Caps */}
          <rect
            x={-bodyW / 2 - capW * 0.45}
            y={-bodyH / 2}
            width={bodyW + capW * 0.9}
            height={bodyH}
            rx={0.32}
            fill={isCementPower ? '#e2e8f0' : '#d4a32c'}
            stroke={isSelected ? '#38bdf8' : '#fef08a'}
            strokeWidth={isSelected ? 0.28 : 0.12}
          />
          {/* Dark Glossy SMD Chip Center (or White Ceramic Power Body) */}
          <rect
            x={-bodyW / 2 + capW * 0.45}
            y={-bodyH / 2 + 0.08}
            width={Math.max(1.2, bodyW - capW * 0.9)}
            height={Math.max(1.1, bodyH - 0.16)}
            rx={0.18}
            fill={isCementPower ? '#f1f5f9' : '#1b2430'}
          />
          {/* Crisp Printed EIA Code (`331`, `102`, `103`...) */}
          <text
            x={0}
            y={0.42}
            textAnchor="middle"
            fontSize={Math.min(1.35, bodyH * 0.62)}
            fontWeight={800}
            fill={isCementPower ? '#0f172a' : '#f8fafc'}
            style={MONO_LAB}
            transform={textFlip}
          >
            {isCementPower ? fp.value.slice(0, 6) : code}
          </text>
        </g>
      );
    }

    // 4. CAPACITORS (Golden-Ochre Ceramic MLCC like C1/C2/C3 in Reference + Electrolytic Aluminum Can)
    if (cid.startsWith('cap-')) {
      const isElec =
        pkg.includes('ELEC') ||
        cid.includes('electrolytic') ||
        cid.includes('low-esr') ||
        cid.includes('tantalum') ||
        cid.includes('supercap');

      if (isElec) {
        const r = Math.min(halfW, halfH) * 0.92;
        const posLeft = (fp.pads[0]?.localXMm ?? -1) <= (fp.pads[1]?.localXMm ?? 1);
        const negSign = posLeft ? 1 : -1;
        return (
          <g pointerEvents="none" data-testid={`pcb-real-cap-elec-${fp.designator}`}>
            <circle
              cx={0}
              cy={0}
              r={r}
              fill="#1e293b"
              stroke={isSelected ? '#38bdf8' : '#cbd5e1'}
              strokeWidth={0.26}
            />
            {/* Brushed Aluminum Top Cap */}
            <circle cx={0} cy={0} r={r * 0.8} fill="#475569" stroke="#94a3b8" strokeWidth={0.14} />
            {/* Vent cross-score */}
            <line x1={-r * 0.45} y1={0} x2={r * 0.45} y2={0} stroke="#1e293b" strokeWidth={0.18} />
            <line x1={0} y1={-r * 0.45} x2={0} y2={r * 0.45} stroke="#1e293b" strokeWidth={0.18} />
            {/* Polarity negative stripe */}
            <path
              d={`M ${(negSign * r * 0.45).toFixed(2)} ${(-r * 0.65).toFixed(2)} A ${(r * 0.8).toFixed(2)} ${(r * 0.8).toFixed(2)} 0 0 ${negSign > 0 ? 1 : 0} ${(negSign * r * 0.45).toFixed(2)} ${(r * 0.65).toFixed(2)} Z`}
              fill="#cbd5e1"
              opacity={0.78}
            />
            <text
              x={-negSign * r * 0.42}
              y={0.45}
              textAnchor="middle"
              fontSize={1.3}
              fontWeight={900}
              fill="#fb7185"
              style={MONO_LAB}
            >
              +
            </text>
          </g>
        );
      }

      // Authentic Warm Golden-Ochre Ceramic MLCC Body (exact match to C1/C2/C3 100nF in reference!)
      const padSpan =
        fp.pads.length === 2
          ? Math.hypot(
              fp.pads[1].localXMm - fp.pads[0].localXMm,
              fp.pads[1].localYMm - fp.pads[0].localYMm
            )
          : fp.widthMm;
      const bodyW = Math.max(3.2, Math.min(fp.widthMm - 1.2, padSpan + 0.5));
      const bodyH = Math.max(2.1, Math.min(3.1, fp.heightMm * 0.82));
      const capW = Math.min(0.95, bodyW * 0.23);

      return (
        <g pointerEvents="none" data-testid={`pcb-real-cap-mlcc-${fp.designator}`}>
          {/* Gold/Tin End Terminations */}
          <rect
            x={-bodyW / 2}
            y={-bodyH / 2}
            width={bodyW}
            height={bodyH}
            rx={0.35}
            fill="#d4a32c"
            stroke={isSelected ? '#38bdf8' : '#fde68a'}
            strokeWidth={isSelected ? 0.28 : 0.14}
          />
          {/* Warm Ochre-Brown Ceramic Dielectric Core */}
          <rect
            x={-bodyW / 2 + capW}
            y={-bodyH / 2 + 0.1}
            width={Math.max(1.2, bodyW - capW * 2)}
            height={Math.max(1.2, bodyH - 0.2)}
            rx={0.18}
            fill="#9e6d24"
          />
          {/* Subtle Top Specular Band */}
          <rect
            x={-bodyW / 2 + capW + 0.15}
            y={-bodyH / 2 + 0.28}
            width={Math.max(0.8, bodyW - capW * 2 - 0.3)}
            height={Math.max(0.4, bodyH * 0.26)}
            rx={0.12}
            fill="#c79238"
            opacity={0.7}
          />
        </g>
      );
    }

    // 5. LIVE GLOWING LEDs (Red / Green / Blue / Yellow / White / RGB)
    if (cid.startsWith('led-') || pkg.includes('LED')) {
      const tel = simResult?.components?.[fp.sourceComponentId];
      const rgb = simResult?.rgbLedStates?.[fp.sourceComponentId];
      const ledOn = rgb
        ? rgb.r + rgb.g + rgb.b > 0.15
        : Boolean(tel && !tel.burnedOut && Math.abs(tel.currentA) > 0.0012);
      const tint = resolveLedTintHex(cid, rgb?.hexColor);
      const r = Math.min(halfW, halfH) * 0.94;
      const flatX = r * 0.78;
      const flatY = Math.sqrt(Math.max(0.01, r * r - flatX * flatX));
      const pathD = `M ${flatX} ${-flatY} A ${r} ${r} 0 1 0 ${flatX} ${flatY} L ${flatX} ${-flatY} Z`;

      return (
        <g pointerEvents="none" data-testid={`pcb-real-led-${fp.designator}`}>
          {ledOn && (
            <circle cx={0} cy={0} r={r * 1.55} fill={tint.glow} opacity={0.28} />
          )}
          <path
            d={pathD}
            fill={ledOn ? tint.on : tint.off}
            stroke={isSelected ? '#38bdf8' : ledOn ? '#ffffff' : '#cbd5e1'}
            strokeWidth={0.24}
          />
          {/* Specular Dome Highlight */}
          <circle
            cx={-r * 0.25}
            cy={-r * 0.25}
            r={r * 0.28}
            fill="#ffffff"
            opacity={ledOn ? 0.65 : 0.22}
          />
        </g>
      );
    }

    // 6. PIN HEADERS / SCREW TERMINALS / CONNECTORS (J1, J_PWR, J_AC, KF301, JST-XH)
    if (
      fp.pcbConnectorKind === 'screw-tb' ||
      fp.pcbConnectorKind === 'jst-xh' ||
      fp.pcbConnectorKind === 'female-header' ||
      fp.pcbConnectorKind === 'male-servo' ||
      pkg.includes('KF301') ||
      pkg.includes('HDR') ||
      pkg.includes('JST') ||
      cid.startsWith('pcb-header-')
    ) {
      const isVerticalHeader = fp.heightMm > fp.widthMm;
      return (
        <g pointerEvents="none" data-testid={`pcb-real-hdr-${fp.designator}`}>
          <rect
            x={-halfW}
            y={-halfH}
            width={fp.widthMm}
            height={fp.heightMm}
            rx={0.55}
            fill="rgba(11, 22, 18, 0.72)"
            stroke={isSelected ? '#38bdf8' : '#e2e8f0'}
            strokeWidth={0.24}
          />
          {/* Clean Side Pin/Net Labels matching J1 (VCC / CLK / LE / GND) in reference */}
          {fp.pads.length <= 10 &&
            fp.pads.map((pad) => {
              const rawLbl = (pad.netId || pad.pinName || pad.pinId).slice(0, 6);
              if (isVerticalHeader) {
                return (
                  <text
                    key={`lbl-${pad.id}`}
                    x={-halfW - 0.85}
                    y={pad.localYMm + 0.45}
                    textAnchor="end"
                    fontSize={1.25}
                    fontWeight={800}
                    fill="#d8e9df"
                    style={MONO_LAB}
                  >
                    {rawLbl}
                  </text>
                );
              }
              return (
                <text
                  key={`lbl-${pad.id}`}
                  x={pad.localXMm}
                  y={-halfH - 0.65}
                  textAnchor="middle"
                  fontSize={1.15}
                  fontWeight={800}
                  fill="#d8e9df"
                  style={MONO_LAB}
                >
                  {rawLbl}
                </text>
              );
            })}
        </g>
      );
    }

    // 7. TO-220 / TO-92 / DIODES / SWITCHES / CRYSTALS / GENERIC PHYSICAL BODY
    const isTo220 = pkg.includes('TO-220') || pkg.includes('TO-126');
    const isTo92 = pkg.includes('TO-92');
    const isDiode = cid.startsWith('diode-') && cid !== 'diode-bridge-db107';
    const isSwitch = cid.startsWith('sw-');
    const isCrystal = cid.includes('crystal');

    if (isTo220) {
      return (
        <g pointerEvents="none">
          <rect
            x={-halfW}
            y={-halfH}
            width={fp.widthMm}
            height={fp.heightMm}
            rx={0.35}
            fill="#161f29"
            stroke={isSelected ? '#38bdf8' : '#cbd5e1'}
            strokeWidth={0.22}
          />
          {/* Brushed Metallic Back Heatsink Tab */}
          <rect
            x={-halfW}
            y={-halfH}
            width={fp.widthMm}
            height={Math.max(1.2, fp.heightMm * 0.34)}
            rx={0.2}
            fill="#94a3b8"
          />
          <text
            x={0}
            y={halfH * 0.48}
            textAnchor="middle"
            fontSize={1.2}
            fontWeight={800}
            fill="#f1f5f9"
            style={MONO_LAB}
            transform={textFlip}
          >
            {fp.partNumber.slice(0, 8)}
          </text>
        </g>
      );
    }

    if (isTo92) {
      const r = Math.min(halfW, halfH) * 0.94;
      return (
        <g pointerEvents="none">
          <path
            d={`M ${(-r).toFixed(2)} ${(r * 0.52).toFixed(2)} L ${(r).toFixed(2)} ${(r * 0.52).toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-r).toFixed(2)} ${(r * 0.52).toFixed(2)} Z`}
            fill="#141e27"
            stroke={isSelected ? '#38bdf8' : '#cbd5e1'}
            strokeWidth={0.24}
          />
        </g>
      );
    }

    if (isDiode) {
      const bodyW = Math.max(3.2, fp.widthMm - 2.2);
      const bodyH = Math.max(1.8, fp.heightMm * 0.72);
      return (
        <g pointerEvents="none">
          {fp.pads.length === 2 && (
            <line
              x1={fp.pads[0].localXMm}
              y1={fp.pads[0].localYMm}
              x2={fp.pads[1].localXMm}
              y2={fp.pads[1].localYMm}
              stroke="#cbd5e1"
              strokeWidth={0.45}
            />
          )}
          <rect
            x={-bodyW / 2}
            y={-bodyH / 2}
            width={bodyW}
            height={bodyH}
            rx={0.45}
            fill={cid.includes('zener') || cid.includes('1n4148') ? '#b45309' : '#141c24'}
            stroke={isSelected ? '#38bdf8' : '#cbd5e1'}
            strokeWidth={0.18}
          />
          {/* Cathode Silver/Dark Band */}
          <rect
            x={bodyW / 2 - Math.min(1.1, bodyW * 0.25)}
            y={-bodyH / 2 + 0.08}
            width={Math.min(0.85, bodyW * 0.2)}
            height={bodyH - 0.16}
            fill={cid.includes('zener') || cid.includes('1n4148') ? '#0f172a' : '#e2e8f0'}
          />
        </g>
      );
    }

    if (isSwitch) {
      const rBtn = Math.min(halfW, halfH) * 0.56;
      return (
        <g pointerEvents="none">
          <rect
            x={-halfW * 0.9}
            y={-halfH * 0.9}
            width={fp.widthMm * 0.9}
            height={fp.heightMm * 0.9}
            rx={0.55}
            fill="#1e293b"
            stroke={isSelected ? '#38bdf8' : '#cbd5e1'}
            strokeWidth={0.22}
          />
          <circle cx={0} cy={0} r={rBtn} fill="#0f172a" stroke="#94a3b8" strokeWidth={0.22} />
          <circle cx={0} cy={0} r={rBtn * 0.55} fill="#334155" />
        </g>
      );
    }

    if (isCrystal) {
      return (
        <g pointerEvents="none">
          <rect
            x={-halfW * 0.92}
            y={-halfH * 0.85}
            width={fp.widthMm * 0.92}
            height={fp.heightMm * 0.85}
            rx={halfH * 0.42}
            fill="#94a3b8"
            stroke={isSelected ? '#38bdf8' : '#f1f5f9'}
            strokeWidth={0.24}
          />
          <text
            x={0}
            y={0.42}
            textAnchor="middle"
            fontSize={1.15}
            fontWeight={800}
            fill="#0f172a"
            style={MONO_LAB}
            transform={textFlip}
          >
            {fp.value.slice(0, 7)}
          </text>
        </g>
      );
    }

    // Fallback: Sleek matte dark component package with crisp silver outline
    return (
      <g pointerEvents="none">
        <rect
          x={-halfW * 0.92}
          y={-halfH * 0.92}
          width={fp.widthMm * 0.92}
          height={fp.heightMm * 0.92}
          rx={0.55}
          fill="#15202b"
          stroke={isSelected ? '#38bdf8' : '#cbd5e1'}
          strokeWidth={0.22}
        />
        <text
          x={0}
          y={0.45}
          textAnchor="middle"
          fontSize={Math.min(1.5, Math.max(1.0, fp.widthMm * 0.14))}
          fontWeight={800}
          fill="#e2e8f0"
          style={MONO_LAB}
          transform={textFlip}
        >
          {fp.partNumber.slice(0, 9)}
        </text>
      </g>
    );
  }
);

PcbRealisticBody.displayName = 'PcbRealisticBody';
