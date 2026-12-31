/**
 * CircuitLoft — Phase 55 High-Clarity 2D PCB Package Orientation & Pin-1 Silkscreen Graphics
 *
 * Renders unmistakable physical orientation cues for BOTH placed 2D PCB footprints AND live
 * placement ghosts (as well as the miniature 2D pinout preview inside PcbPartLibraryPanel):
 *  - Universal bright square Pin-1 pad + external directional `▸ 1` reference triangle
 *  - DIP ICs: bold semicircular U-notch on Pin-1 end + Pin-1 dot
 *  - Screw terminals / connectors (KF301, JST-XH): wire-entry direction arrows + `WIRE IN` bar
 *  - TO-220 / TO-126: thick metallic heatsink back tab bar + pin legend (IN/GND/OUT, G/D/S)
 *  - TO-92: authentic D-shaped arc + distinct bold Flat Side
 *  - Diodes / LEDs / Electrolytic Capacitors: wide cathode band (`K / −`), flat cathode rim, bold `+`
 *  - 4-corner modules / switches / bridges / displays: front chevron (`▲`) + corner numbers (`1, 2, 3, 4`)
 */

import React from 'react';
import type { PcbFootprint, PcbPad } from '../core/pcb';

export type PcbSilkPackageStyle =
  | 'dip'
  | 'terminal'
  | 'to220'
  | 'to92'
  | 'led'
  | 'cap-elec'
  | 'diode'
  | 'multi-corner'
  | 'generic';

const MONO_SILK: React.CSSProperties = {
  fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace",
  direction: 'ltr',
  unicodeBidi: 'bidi-override',
};

export function classifyPcbSilkPackageStyle(fp: PcbFootprint): PcbSilkPackageStyle {
  const pkg = (fp.packageName || '').toUpperCase();
  const cid = (fp.catalogId || '').toLowerCase();
  const glb = (fp.glbPath || '').toLowerCase();

  if (
    fp.pcbConnectorKind === 'screw-tb' ||
    fp.pcbConnectorKind === 'jst-xh' ||
    pkg.includes('KF301') ||
    pkg.startsWith('TB-') ||
    pkg.includes('JST') ||
    cid === 'pcb-header-pwr-2pin' ||
    cid === 'pcb-header-ac-2pin' ||
    glb.includes('kf301') ||
    glb.includes('jst_xh')
  ) {
    return 'terminal';
  }

  if (
    pkg.includes('TO-220') ||
    pkg.includes('TO220') ||
    pkg.includes('TO-126') ||
    pkg.includes('TO126') ||
    cid.startsWith('reg-lm78') ||
    cid.startsWith('reg-lm317') ||
    cid.startsWith('scr-') ||
    cid.startsWith('triac-') ||
    cid.startsWith('igbt-')
  ) {
    return 'to220';
  }

  if (pkg.includes('TO-92') || pkg.includes('TO92') || cid === 'diode-tl431') {
    return 'to92';
  }

  if (pkg.includes('LED') || cid.startsWith('led-')) {
    return 'led';
  }

  if (
    pkg.includes('ELEC') ||
    cid.includes('cap-elec') ||
    cid.includes('cap-family-electrolytic') ||
    cid.includes('cap-family-low-esr') ||
    cid.includes('cap-family-tantalum') ||
    cid.includes('cap-family-supercap')
  ) {
    return 'cap-elec';
  }

  if (
    (cid.startsWith('diode-') && cid !== 'diode-bridge-db107') ||
    pkg.startsWith('DO-') ||
    pkg.startsWith('SOD-')
  ) {
    return 'diode';
  }

  if (
    pkg.startsWith('DIP-') &&
    !pkg.includes('BRIDGE') &&
    !cid.startsWith('display-') &&
    !cid.startsWith('sw-') &&
    fp.pads.length >= 6
  ) {
    return 'dip';
  }

  if (
    fp.pads.length >= 4 ||
    cid.startsWith('sw-') ||
    cid.startsWith('display-') ||
    cid.includes('relay') ||
    cid.includes('bridge') ||
    pkg.includes('ESP')
  ) {
    return 'multi-corner';
  }

  return 'generic';
}

/** Find the primary Pin-1 / Anode / Positive reference pad of any footprint */
export function resolvePin1Pad(fp: PcbFootprint): PcbPad | null {
  if (fp.pads.length === 0) return null;
  const firstRect = fp.pads.find((p) => p.shape === 'rect');
  return firstRect ?? fp.pads[0];
}

export interface PcbFootprintSilkscreenMarksProps {
  fp: PcbFootprint;
  silkColor: string;
  isGhost?: boolean;
  showPinLabelsAlways?: boolean;
}

export const PcbFootprintSilkscreenMarks: React.FC<PcbFootprintSilkscreenMarksProps> = React.memo(
  ({ fp, silkColor, isGhost = false, showPinLabelsAlways = false }) => {
    const style = classifyPcbSilkPackageStyle(fp);
    const halfW = fp.widthMm / 2;
    const halfH = fp.heightMm / 2;
    const pin1 = resolvePin1Pad(fp);
    const accent = '#fbbf24';
    const cyan = '#38bdf8';
    /** Counter-rotate local silkscreen text when footprint is rotated 180° so labels NEVER appear upside-down */
    const uprightAt = (x: number, y: number): string | undefined =>
      fp.rotationDeg === 180 ? `rotate(180, ${x.toFixed(2)}, ${y.toFixed(2)})` : undefined;

    // External Pin-1 directional pointer triangle + `1` badge positioned cleanly outside silkscreen
    const renderPin1ExternalMarker = () => {
      if (!pin1) return null;
      // Pick closest outer edge to Pin 1 pad
      const nearLeft = pin1.localXMm <= 0;
      const tipX = nearLeft ? -halfW - 0.28 : halfW + 0.28;
      const baseX = nearLeft ? -halfW - 1.48 : halfW + 1.48;
      const py = Math.max(-halfH + 0.9, Math.min(halfH - 0.9, pin1.localYMm));
      const textX = nearLeft ? -halfW - 2.15 : halfW + 2.15;

      return (
        <g pointerEvents="none" data-testid={`pcb-pin1-marker-${fp.designator}`}>
          <polygon
            points={`${tipX},${py} ${baseX},${py - 0.72} ${baseX},${py + 0.72}`}
            fill={accent}
            stroke="#0f172a"
            strokeWidth={0.14}
          />
          <text
            x={textX}
            y={py}
            textAnchor={fp.rotationDeg === 180 ? (nearLeft ? 'start' : 'end') : nearLeft ? 'end' : 'start'}
            dominantBaseline="central"
            fontSize={1.35}
            fontWeight={900}
            fill={accent}
            stroke="rgba(7,12,20,0.9)"
            strokeWidth={0.34}
            style={{ ...MONO_SILK, paintOrder: 'stroke' }}
            transform={uprightAt(textX, py)}
          >
            1
          </text>
        </g>
      );
    };

    return (
      <g pointerEvents="none" data-package-style={style}>
        {/* Base Silkscreen Silhouette tailored to real physical package */}
        {style === 'led' && fp.pads.length === 2 ? (
          (() => {
            const r = Math.min(halfW, halfH);
            const flatX = r * 0.78;
            const flatY = Math.sqrt(Math.max(0.01, r * r - flatX * flatX));
            const cathodeRight = (fp.pads[1]?.localXMm ?? 1) >= (fp.pads[0]?.localXMm ?? -1);
            const fx = cathodeRight ? flatX : -flatX;
            // Circular dome with flat cathode edge!
            const pathD = cathodeRight
              ? `M ${fx} ${-flatY} A ${r} ${r} 0 1 0 ${fx} ${flatY} L ${fx} ${-flatY} Z`
              : `M ${fx} ${flatY} A ${r} ${r} 0 1 0 ${fx} ${-flatY} L ${fx} ${flatY} Z`;
            return (
              <>
                <path
                  d={pathD}
                  fill="rgba(15, 23, 42, 0.34)"
                  stroke={silkColor}
                  strokeWidth={0.26}
                />
                {/* Highlighted Flat Cathode Rim */}
                <line
                  x1={fx}
                  y1={-flatY}
                  x2={fx}
                  y2={flatY}
                  stroke={accent}
                  strokeWidth={0.55}
                  strokeLinecap="round"
                />
                {/* Clear + Anode and − Cathode labels */}
                <text
                  x={cathodeRight ? -halfW - 0.8 : halfW + 0.8}
                  y={0.55}
                  textAnchor={cathodeRight ? 'end' : 'start'}
                  fontSize={1.7}
                  fontWeight={900}
                  fill="#f87171"
                  style={MONO_SILK}
                >
                  +
                </text>
                <text
                  x={cathodeRight ? halfW + 0.8 : -halfW - 0.8}
                  y={0.55}
                  textAnchor={cathodeRight ? 'start' : 'end'}
                  fontSize={1.7}
                  fontWeight={900}
                  fill={accent}
                  style={MONO_SILK}
                >
                  −
                </text>
              </>
            );
          })()
        ) : style === 'cap-elec' ? (
          (() => {
            const r = Math.min(halfW, halfH);
            const posLeft = (fp.pads[0]?.localXMm ?? -1) <= (fp.pads[1]?.localXMm ?? 1);
            const negSign = posLeft ? 1 : -1;
            const stripeX = negSign * r * 0.46;
            const chordY = Math.sqrt(Math.max(0.01, r * r - stripeX * stripeX));
            return (
              <>
                <circle
                  cx={0}
                  cy={0}
                  r={r}
                  fill="rgba(15, 23, 42, 0.34)"
                  stroke={silkColor}
                  strokeWidth={0.25}
                />
                {/* Shaded negative (−) crescent on cathode side */}
                <path
                  d={
                    posLeft
                      ? `M ${stripeX} ${-chordY} A ${r} ${r} 0 0 1 ${stripeX} ${chordY} Z`
                      : `M ${stripeX} ${chordY} A ${r} ${r} 0 0 1 ${stripeX} ${-chordY} Z`
                  }
                  fill="rgba(251, 191, 36, 0.36)"
                  stroke={accent}
                  strokeWidth={0.26}
                />
                <text
                  x={-negSign * (r + 0.9)}
                  y={0.55}
                  textAnchor={posLeft ? 'end' : 'start'}
                  fontSize={1.75}
                  fontWeight={900}
                  fill="#f87171"
                  style={MONO_SILK}
                >
                  +
                </text>
                <text
                  x={negSign * (r * 0.74)}
                  y={0.55}
                  textAnchor="middle"
                  fontSize={1.65}
                  fontWeight={900}
                  fill={accent}
                  style={MONO_SILK}
                >
                  −
                </text>
              </>
            );
          })()
        ) : style === 'to92' ? (
          <>
            {/* Authentic TO-92 D-shape: curved back arc + distinct bold FLAT front edge */}
            <path
              d={`M ${-halfW + 0.5} ${halfH - 0.35} L ${halfW - 0.5} ${halfH - 0.35} A ${halfW - 0.5} ${halfH + 0.65} 0 1 0 ${-halfW + 0.5} ${halfH - 0.35} Z`}
              fill="rgba(15, 23, 42, 0.34)"
              stroke={silkColor}
              strokeWidth={0.24}
            />
            <line
              x1={-halfW + 0.45}
              y1={halfH - 0.35}
              x2={halfW - 0.45}
              y2={halfH - 0.35}
              stroke={accent}
              strokeWidth={0.56}
              strokeLinecap="round"
            />
            <text
              x={0}
              y={halfH + 1.15}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={1.0}
              fontWeight={800}
              fill={accent}
              style={MONO_SILK}
              transform={uprightAt(0, halfH + 1.15)}
            >
              FLAT
            </text>
          </>
        ) : (
          <>
            <rect
              x={-halfW}
              y={-halfH}
              width={fp.widthMm}
              height={fp.heightMm}
              rx={0.55}
              fill={isGhost ? 'rgba(15, 23, 42, 0.48)' : 'rgba(15, 23, 42, 0.30)'}
              stroke={silkColor}
              strokeWidth={0.24}
            />

            {/* DIP IC: Bold Semicircular U-Notch on Pin-1 End (-halfW) + Pin-1 Dot */}
            {style === 'dip' && (
              <>
                <path
                  d={`M ${-halfW} -1.45 A 1.45 1.45 0 0 1 ${-halfW} 1.45`}
                  fill="rgba(251, 191, 36, 0.25)"
                  stroke={accent}
                  strokeWidth={0.42}
                />
                {pin1 && (
                  <circle
                    cx={-halfW + 1.45}
                    cy={pin1.localYMm > 0 ? halfH - 1.35 : -halfH + 1.35}
                    r={0.52}
                    fill={accent}
                  />
                )}
              </>
            )}

            {/* TO-220 / TO-126: Thick Metallic Heatsink Back Tab Bar along top/back edge (-halfH) */}
            {style === 'to220' && (
              <>
                <rect
                  x={-halfW + 0.15}
                  y={-halfH + 0.15}
                  width={fp.widthMm - 0.3}
                  height={1.15}
                  rx={0.2}
                  fill="rgba(203, 213, 225, 0.55)"
                  stroke={accent}
                  strokeWidth={0.28}
                />
                <line
                  x1={-halfW + 0.35}
                  y1={-halfH + 1.35}
                  x2={halfW - 0.35}
                  y2={-halfH + 1.35}
                  stroke={accent}
                  strokeWidth={0.34}
                />
                <text
                  x={0}
                  y={-halfH - 0.75}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={0.98}
                  fontWeight={800}
                  fill={accent}
                  style={MONO_SILK}
                  transform={uprightAt(0, -halfH - 0.75)}
                >
                  HEATSINK TAB
                </text>
              </>
            )}

            {/* Screw Terminals & Edge Connectors (KF301 / JST-XH): Wire Entry Direction Arrow */}
            {style === 'terminal' && (
              <>
                {/* Open entry lip bar along +halfH outward face */}
                <line
                  x1={-halfW + 0.6}
                  y1={halfH - 0.65}
                  x2={halfW - 0.6}
                  y2={halfH - 0.65}
                  stroke={cyan}
                  strokeWidth={0.42}
                  strokeDasharray="1.1 0.55"
                />
                {/* Compact outward wire-entry chevron placed cleanly inside the open entry lip so it never collides with J_PWR / J_AC silkscreen */}
                <polygon
                  points={`0,${halfH + 1.15} -0.75,${halfH + 0.22} 0.75,${halfH + 0.22}`}
                  fill={cyan}
                  stroke="#0f172a"
                  strokeWidth={0.14}
                />
                <text
                  x={0}
                  y={halfH - 1.48}
                  direction="ltr"
                  unicodeBidi="bidi-override"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={0.82}
                  fontWeight={800}
                  fill={cyan}
                  stroke="rgba(7,12,20,0.92)"
                  strokeWidth={0.24}
                  style={{ ...MONO_SILK, paintOrder: 'stroke' }}
                  transform={uprightAt(0, halfH - 1.48)}
                >
                  WIRE IN
                </text>
              </>
            )}

            {/* Axial Diode: Wide Bright Cathode Band (K) + miniature diode schematic arrow */}
            {style === 'diode' && (
              <>
                <rect
                  x={halfW - 2.3}
                  y={-halfH + 0.2}
                  width={1.15}
                  height={fp.heightMm - 0.4}
                  fill={accent}
                />
                <polygon
                  points={`-1.2,-1.1 1.0,0 -1.2,1.1`}
                  fill="none"
                  stroke={silkColor}
                  strokeWidth={0.22}
                />
                <line x1={1.15} y1={-1.1} x2={1.15} y2={1.1} stroke={accent} strokeWidth={0.3} />
                <text
                  x={-halfW - 0.8}
                  y={0.5}
                  textAnchor="end"
                  fontSize={1.3}
                  fontWeight={800}
                  fill="#f87171"
                  style={MONO_SILK}
                >
                  A
                </text>
                <text
                  x={halfW + 0.8}
                  y={0.5}
                  textAnchor="start"
                  fontSize={1.3}
                  fontWeight={900}
                  fill={accent}
                  style={MONO_SILK}
                >
                  K
                </text>
              </>
            )}

            {/* 4-Corner Modules / Switches / Bridges / Displays: Front Chevron + Corner Numbers 1..4 */}
            {style === 'multi-corner' && (
              <>
                <polygon
                  points={`0,${-halfH - 1.5} -0.95,${-halfH - 0.25} 0.95,${-halfH - 0.25}`}
                  fill={cyan}
                  stroke="#0f172a"
                  strokeWidth={0.12}
                />
                {(
                  [
                    { n: '1', x: -halfW + 0.95, y: -halfH + 1.45, c: accent },
                    { n: '2', x: halfW - 0.95, y: -halfH + 1.45, c: silkColor },
                    { n: '3', x: halfW - 0.95, y: halfH - 0.55, c: silkColor },
                    { n: '4', x: -halfW + 0.95, y: halfH - 0.55, c: silkColor },
                  ] as const
                ).map((cn) => (
                  <text
                    key={cn.n}
                    x={cn.x}
                    y={cn.y}
                    textAnchor="middle"
                    fontSize={1.15}
                    fontWeight={800}
                    fill={cn.c}
                    opacity={cn.n === '1' ? 0.98 : 0.62}
                    style={MONO_SILK}
                  >
                    {cn.n}
                  </text>
                ))}
              </>
            )}
          </>
        )}

        {/* Always show bright external Pin-1 pointer `▸ 1` on polarized, multi-pin, or ghost parts */}
        {(fp.isPolarized || fp.pads.length >= 3 || isGhost) && renderPin1ExternalMarker()}

        {/* Always show upright key pin labels on TO-220, TO-92, Terminals & Placement Ghost (never upside-down!) */}
        {(showPinLabelsAlways ||
          isGhost ||
          style === 'to220' ||
          style === 'to92' ||
          style === 'terminal') &&
          fp.pads.length <= 8 &&
          fp.pads.map((pad) => {
            const ly = pad.localYMm - pad.diameterMm * 0.5 - 0.65;
            return (
              <text
                key={`olbl-${pad.id}`}
                x={pad.localXMm}
                y={ly}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={0.92}
                fontWeight={800}
                fill={pad.shape === 'rect' ? accent : '#e2e8f0'}
                stroke="rgba(7,12,20,0.88)"
                strokeWidth={0.26}
                style={{ ...MONO_SILK, paintOrder: 'stroke' }}
                transform={uprightAt(pad.localXMm, ly)}
              >
                {pad.pinName}
              </text>
            );
          })}
      </g>
    );
  }
);

/** Miniature 2D Pin-1 & Package Orientation Legend SVG for PcbPartLibraryPanel & 3D Preview Popover */
export const MiniPcbOrientationDiagram: React.FC<{
  fp: PcbFootprint;
  width?: number;
  height?: number;
}> = React.memo(({ fp, width = 112, height = 74 }) => {
  const padMargin = 4.6;
  const vw = Math.max(14, fp.widthMm + padMargin * 2);
  const vh = Math.max(11, fp.heightMm + padMargin * 2);
  return (
    <svg
      width={width}
      height={height}
      viewBox={`${-vw / 2} ${-vh / 2} ${vw} ${vh}`}
      direction="ltr"
      style={{
        display: 'block',
        background: 'rgba(11, 74, 43, 0.35)',
        border: '1px solid rgba(56, 189, 248, 0.28)',
        borderRadius: 6,
      }}
      data-testid="pcb-mini-orientation-svg"
    >
      <PcbFootprintSilkscreenMarks
        fp={fp}
        silkColor="#f8fafc"
        isGhost={false}
        showPinLabelsAlways={true}
      />
      {fp.pads.map((pad, idx) => {
        const isPin1 = idx === 0 || pad.shape === 'rect';
        const r = pad.diameterMm / 2;
        return (
          <g key={pad.id} transform={`translate(${pad.localXMm}, ${pad.localYMm})`}>
            {isPin1 ? (
              <rect
                x={-r}
                y={-r}
                width={pad.diameterMm}
                height={pad.diameterMm}
                rx={0.2}
                fill="#eab308"
                stroke="#fef08a"
                strokeWidth={0.18}
              />
            ) : (
              <circle r={r} fill="#d9a441" stroke="#78350f" strokeWidth={0.14} />
            )}
            <circle r={pad.drillMm / 2} fill="#070c14" />
          </g>
        );
      })}
    </svg>
  );
});
