/**
 * CircuitLoft — Realistic 2D Physical Package & Pinout SVG Diagrams (Phase 1 + Phase 2)
 *
 * Shows authentic component silhouettes, flat face/heatsink tab, polarity stripe,
 * IEC 60062 resistor bands, LED dome & flat cathode rim, DIP-8 pin-1 notch,
 * E-I transformer, rotary potentiometer, glass fuse, tactile switch, and bench instruments.
 */

import React from 'react';
import {
  getBlackBoxDefinition,
  isBlackBoxCatalogId,
  isReal3dPcbBoardBlackBox,
} from '../core/blackbox';
import type { CatalogDevice } from '../core/catalog';
import { resistanceToColorBands } from '../core/colorCodes';
import type { LedColorId } from '../core/contracts';

const LED_PALETTE: Record<LedColorId, { main: string; hi: string; dark: string }> = {
  red: { main: '#ef4444', hi: '#fca5a5', dark: '#991b1b' },
  green: { main: '#22c55e', hi: '#86efac', dark: '#166534' },
  blue: { main: '#3b82f6', hi: '#93c5fd', dark: '#1e3a8a' },
  yellow: { main: '#eab308', hi: '#fef08a', dark: '#854d0e' },
  white: { main: '#e2e8f0', hi: '#ffffff', dark: '#64748b' },
};

export interface PhysicalPreviewProps {
  device: CatalogDevice;
  overrideOhms?: number;
  overrideBandCount?: 4 | 5;
  className?: string;
}

export const PhysicalPreview: React.FC<PhysicalPreviewProps> = ({
  device,
  overrideOhms,
  overrideBandCount,
  className = '',
}) => {
  const accent = 'var(--schematic-accent, #38bdf8)';
  const pinColor = 'var(--schematic-pin, #34d399)';
  const muted = 'var(--schematic-muted, #8ea3bc)';

  const renderPackage = () => {
    switch (device.physicalPreviewId) {
      case 'resistor-axial': {
        const ohms = overrideOhms ?? device.defaultNumericValue ?? 1000;
        const hasBands = Boolean(device.assetContract.colorBandMeshName);
        if (!hasBands) {
          const isCement = device.id === 'res-family-cement-5w';
          const isSmd = device.id === 'res-family-smd-thinfilm';
          const isFusible = device.id === 'res-family-fusible-1w';
          const isMox = device.id === 'res-family-oxide-2w';
          const valStr = ohms >= 1e6 ? `${(ohms / 1e6).toPrecision(3)} MΩ` : ohms >= 1e3 ? `${(ohms / 1e3).toPrecision(3)} kΩ` : ohms >= 1 ? `${Number(ohms.toPrecision(3))} Ω` : `${Math.round(ohms * 1000)} mΩ`;
          return (
            <g>
              <path d="M 32 104 L 32 62 L 60 62" fill="none" stroke="#cbd5e1" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M 180 62 L 208 62 L 208 104" fill="none" stroke="#cbd5e1" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
              {isCement ? (
                <>
                  <rect x="58" y="38" width="124" height="48" rx="4" fill="#eceae2" stroke="#94a3b8" strokeWidth="1.8" />
                  <text x="120" y="59" textAnchor="middle" fill="#1e293b" fontSize="11.5" fontWeight="800" direction="ltr">5W • {valStr}</text>
                  <text x="120" y="74" textAnchor="middle" fill="#475569" fontSize="8.5" fontWeight="700" direction="ltr">SQP CEMENT CERAMIC</text>
                </>
              ) : isSmd ? (
                <>
                  <rect x="64" y="42" width="112" height="40" rx="5" fill="#166534" stroke="#22c55e" strokeWidth="1.6" />
                  <rect x="98" y="53" width="44" height="18" rx="2" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1.2" />
                  <rect x="96" y="53" width="7" height="18" fill="#e2e8f0" />
                  <rect x="137" y="53" width="7" height="18" fill="#e2e8f0" />
                  <text x="120" y="65" textAnchor="middle" fill="#f8fafc" fontSize="8" fontWeight="800" direction="ltr">0603</text>
                </>
              ) : (
                <>
                  <rect
                    x="60"
                    y="44"
                    width="120"
                    height="36"
                    rx="11"
                    fill={isMox ? '#3b82a6' : isFusible ? '#64748b' : '#94a3b8'}
                    stroke="#334155"
                    strokeWidth="1.6"
                  />
                  {isFusible && <rect x="148" y="45" width="12" height="34" fill="#f59e0b" opacity="0.88" />}
                  <text x="118" y="66" textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="800" direction="ltr">
                    {isMox ? 'MOX 2W' : isFusible ? 'FUSIBLE 1W' : device.partNumber}
                  </text>
                </>
              )}
              <text x="32" y="122" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 1</text>
              <text x="208" y="122" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 2</text>
              <text x="120" y="25" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700" direction="ltr">
                {valStr} • {device.packageName}
              </text>
            </g>
          );
        }
        const bandCount = overrideBandCount ?? device.defaultBandCount ?? 4;
        const tol = device.defaultTolerancePercent ?? (bandCount === 5 ? 1 : 5);
        const bands = resistanceToColorBands(ohms, bandCount, tol);
        const isMetalFilm = bandCount === 5;
        const bodyBase = isMetalFilm ? '#4c9ad6' : '#d8b482';
        const bodyHi = isMetalFilm ? '#7cc0f2' : '#ecd1a5';
        const bodyLo = isMetalFilm ? '#2c6da3' : '#ae844e';
        const bandXs = bandCount === 5 ? [77, 94, 111, 128, 155] : [80, 102, 124, 155];

        return (
          <g>
            <defs>
              <linearGradient id="resBodyGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={bodyHi} />
                <stop offset="48%" stopColor={bodyBase} />
                <stop offset="100%" stopColor={bodyLo} />
              </linearGradient>
              <linearGradient id="leadChrome" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f8fafc" />
                <stop offset="50%" stopColor="#94a3b8" />
                <stop offset="100%" stopColor="#475569" />
              </linearGradient>
            </defs>
            <path d="M 32 104 L 32 62 L 64 62" fill="none" stroke="url(#leadChrome)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M 176 62 L 208 62 L 208 104" fill="none" stroke="url(#leadChrome)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
            <path
              d="M 64 46 C 72 44, 78 48, 86 48 L 154 48 C 162 48, 168 44, 176 46 C 181 48, 182 54, 182 62 C 182 70, 181 76, 176 78 C 168 80, 162 76, 154 76 L 86 76 C 78 76, 72 80, 64 78 C 59 76, 58 70, 58 62 C 58 54, 59 48, 64 46 Z"
              fill="url(#resBodyGrad)"
              stroke="rgba(0,0,0,0.3)"
              strokeWidth="1.2"
            />
            {bands.hexColors.map((hex, idx) => (
              <rect
                key={idx}
                x={bandXs[idx]}
                y="47.5"
                width={bandCount === 5 ? 9 : 11}
                height="29"
                rx="1.5"
                fill={hex}
                stroke="rgba(0,0,0,0.28)"
                strokeWidth="0.6"
              />
            ))}
            <rect x="66" y="51" width="108" height="4" rx="2" fill="rgba(255,255,255,0.28)" />
            <text x="32" y="122" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 1</text>
            <text x="208" y="122" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 2</text>
            <text x="120" y="25" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700" direction="ltr">
              {bands.formattedValue} • ±{bands.tolerancePercent}% ({bandCount}-Band)
            </text>
            <text x="120" y="122" textAnchor="middle" fill={muted} fontSize="9.5" direction="ltr">
              {device.packageName}
            </text>
          </g>
        );
      }

      case 'led-5mm': {
        const pal = LED_PALETTE[device.defaultParams15.ledColor ?? 'red'];
        return (
          <g>
            {/* Longer + Anode lead, shorter - Cathode lead */}
            <rect x="103" y="84" width="4.5" height="38" rx="2" fill="#cbd5e1" />
            <rect x="132.5" y="84" width="4.5" height="27" rx="2" fill="#94a3b8" />
            {/* 5mm Domed Lens + Base Flange with Flat Cathode Edge */}
            <path d="M 94 78 L 94 46 A 26 26 0 0 1 146 46 L 146 78 Z" fill={pal.main} fillOpacity="0.82" stroke={pal.dark} strokeWidth="1.6" />
            <rect x="88" y="76" width="60" height="8" rx="2" fill={pal.main} stroke={pal.dark} strokeWidth="1.4" />
            {/* Internal anode post & cathode cup */}
            <rect x="103" y="54" width="4" height="24" fill="#cbd5e1" opacity="0.7" />
            <polygon points="122,52 136,52 136,78 128,78 128,60 122,56" fill="#cbd5e1" opacity="0.7" />
            {/* Gloss highlight */}
            <ellipse cx="107" cy="40" rx="6" ry="12" fill={pal.hi} opacity="0.45" />
            <text x="80" y="114" textAnchor="end" fill="#ef4444" fontSize="10.5" fontWeight="700" direction="ltr">+ Anode (Long)</text>
            <text x="160" y="108" textAnchor="start" fill={accent} fontSize="10.5" fontWeight="700" direction="ltr">− Cathode (Flat)</text>
            <text x="120" y="15" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">
              5mm DOME LED • {device.defaultValue}
            </text>
          </g>
        );
      }

      case 'diode-do41': {
        const isGlass = device.id.includes('1n4148') || device.id.includes('zener');
        const bodyFill = isGlass ? '#d97706' : '#181c22';
        const bandFill = isGlass ? '#18181b' : '#cbd5e1';
        return (
          <g>
            <path d="M 30 104 L 30 62 L 66 62" fill="none" stroke="#cbd5e1" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M 174 62 L 210 62 L 210 104" fill="none" stroke="#cbd5e1" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="64" y="45" width="112" height="34" rx="8" fill={bodyFill} stroke="#64748b" strokeWidth="1.6" />
            {/* Cathode Polarity Band on Right */}
            <rect x="148" y="46" width="15" height="32" fill={bandFill} />
            <rect x="70" y="49" width="98" height="4" rx="2" fill="rgba(255,255,255,0.22)" />
            <text x="108" y="66" textAnchor="middle" fill="#f8fafc" fontSize="10" fontWeight="700" direction="ltr">
              {device.partNumber}
            </text>
            <text x="30" y="122" textAnchor="middle" fill="#ef4444" fontSize="10.5" fontWeight="700" direction="ltr">A (+)</text>
            <text x="210" y="122" textAnchor="middle" fill={accent} fontSize="10.5" fontWeight="700" direction="ltr">K (Band −)</text>
            <text x="120" y="27" textAnchor="middle" fill={muted} fontSize="10" fontWeight="700" direction="ltr">
              {device.packageName} • AXIAL DIODE
            </text>
          </g>
        );
      }

      case 'transformer-ei':
        return (
          <g>
            {/* Laminated E-I Steel Core */}
            <rect x="52" y="24" width="136" height="72" rx="6" fill="#475569" stroke="#94a3b8" strokeWidth="2" />
            {[32, 40, 48, 56, 64, 72, 80, 88].map((y) => (
              <line key={y} x1="54" y1={y} x2="186" y2={y} stroke="#334155" strokeWidth="1.4" />
            ))}
            {/* Copper Windings Bobbin */}
            <rect x="86" y="18" width="68" height="84" rx="4" fill="#b45309" stroke="#f59e0b" strokeWidth="1.6" />
            <text x="120" y="56" textAnchor="middle" fill="#fef3c7" fontSize="10" fontWeight="800" direction="ltr">
              {device.partNumber}
            </text>
            <text x="120" y="71" textAnchor="middle" fill="#fde68a" fontSize="9" fontWeight="700" direction="ltr">
              {device.defaultValue}
            </text>
            {/* Left Primary Pins & Right Secondary Pins */}
            <rect x="66" y="96" width="4.5" height="18" fill="#cbd5e1" />
            <rect x="86" y="96" width="4.5" height="18" fill="#cbd5e1" />
            <rect x="136" y="96" width="4.5" height="18" fill="#cbd5e1" />
            <rect x="154" y="96" width="4.5" height="18" fill="#38bdf8" />
            <rect x="172" y="96" width="4.5" height="18" fill="#cbd5e1" />
            <text x="76" y="128" textAnchor="middle" fill="#ef4444" fontSize="9.5" fontWeight="700" direction="ltr">PRI1/2</text>
            <text x="156" y="128" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">SEC1/CT/SEC2</text>
          </g>
        );

      case 'ic-dip8': {
        const is555 = device.id.includes('555');
        const leftLabels = is555 ? ['1:GND', '2:TRG', '3:OUT', '4:RST'] : ['1:OFF', '2:IN-', '3:IN+', '4:V-'];
        const rightLabels = is555 ? ['8:VCC', '7:DIS', '6:THR', '5:CTL'] : ['8:NC', '7:V+', '6:OUT', '5:OFF'];
        return (
          <g>
            {/* Black Epoxy DIP-8 Body */}
            <rect x="80" y="18" width="80" height="98" rx="4" fill="#181c22" stroke="#475569" strokeWidth="1.8" />
            {/* Pin-1 Semicircle Notch */}
            <path d="M 110 18 A 10 10 0 0 0 130 18" fill="var(--bg-preview, #0a1019)" stroke="#64748b" strokeWidth="1.4" />
            <circle cx="92" cy="30" r="3" fill={accent} />
            <text x="120" y="66" textAnchor="middle" fill="#f1f5f9" fontSize="11.5" fontWeight="800" direction="ltr">
              {device.partNumber}
            </text>
            <text x="120" y="80" textAnchor="middle" fill="#94a3b8" fontSize="8.5" direction="ltr">
              DIP-8 • 7.62mm
            </text>
            {/* 8 Gull-Wing Legs + Strict LTR Labels */}
            {[32, 54, 76, 98].map((y, idx) => (
              <g key={y}>
                <rect x="64" y={y - 3} width="16" height="6" rx="1" fill="#cbd5e1" />
                <rect x="160" y={y - 3} width="16" height="6" rx="1" fill="#cbd5e1" />
                <text x="58" y={y + 3.5} textAnchor="end" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">
                  {leftLabels[idx]}
                </text>
                <text x="182" y={y + 3.5} textAnchor="start" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">
                  {rightLabels[idx]}
                </text>
              </g>
            ))}
            <text x="120" y="131" textAnchor="middle" fill={muted} fontSize="9" direction="ltr">
              STRADDLES CENTER TRENCH (E / F)
            </text>
          </g>
        );
      }

      case 'potentiometer-rotary':
        return (
          <g>
            {/* Square Trim/Pot Housing */}
            <rect x="76" y="26" width="88" height="58" rx="8" fill="#1d4ed8" stroke="#60a5fa" strokeWidth="1.6" />
            {/* Rotary Shaft & Knob */}
            <circle cx="120" cy="54" r="21" fill="#334155" stroke="#cbd5e1" strokeWidth="2" />
            <line x1="120" y1="54" x2="120" y2="36" stroke="#f8fafc" strokeWidth="3.2" strokeLinecap="round" />
            {/* 3 Leads (generous 28px spacing) */}
            <rect x="89.5" y="84" width="5" height="26" rx="1" fill="#cbd5e1" />
            <rect x="117.5" y="84" width="5" height="26" rx="1" fill="#38bdf8" />
            <rect x="145.5" y="84" width="5" height="26" rx="1" fill="#cbd5e1" />
            <text x="92" y="126" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="800" direction="ltr">1:CCW</text>
            <text x="120" y="126" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="800" direction="ltr">2:W</text>
            <text x="148" y="126" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="800" direction="ltr">3:CW</text>
            <text x="120" y="16" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">
              ROTARY POT • {device.defaultValue}
            </text>
          </g>
        );

      case 'fuse-glass':
        return (
          <g>
            <path d="M 30 104 L 30 62 L 62 62" fill="none" stroke="#cbd5e1" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M 178 62 L 210 62 L 210 104" fill="none" stroke="#cbd5e1" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            {/* Glass Cylinder */}
            <rect x="78" y="47" width="84" height="30" fill="rgba(186,230,253,0.18)" stroke="#93c5fd" strokeWidth="1.5" />
            {/* Inner Fuse Filament */}
            <line x1="80" y1="62" x2="160" y2="62" stroke="#fbbf24" strokeWidth="2.2" />
            {/* Metallic End Caps */}
            <rect x="60" y="45" width="22" height="34" rx="4" fill="#94a3b8" stroke="#e2e8f0" strokeWidth="1.4" />
            <rect x="158" y="45" width="22" height="34" rx="4" fill="#94a3b8" stroke="#e2e8f0" strokeWidth="1.4" />
            <text x="120" y="28" textAnchor="middle" fill={accent} fontSize="12" fontWeight="800" direction="ltr">
              {device.partNumber} ({device.defaultValue})
            </text>
            <text x="30" y="122" textAnchor="middle" fill={pinColor} fontSize="10.5" fontWeight="700" direction="ltr">Pin 1</text>
            <text x="210" y="122" textAnchor="middle" fill={pinColor} fontSize="10.5" fontWeight="700" direction="ltr">Pin 2</text>
          </g>
        );

      case 'switch-tactile':
        return (
          <g>
            {/* Square Metal Frame + Round Black Button */}
            <rect x="76" y="24" width="88" height="72" rx="8" fill="#cbd5e1" stroke="#64748b" strokeWidth="2" />
            <circle cx="120" cy="60" r="22" fill="#181c22" stroke="#475569" strokeWidth="2" />
            <circle cx="120" cy="60" r="14" fill="#27272a" />
            {/* 4 Corner Pins */}
            <rect x="62" y="34" width="14" height="7" rx="1.5" fill="#94a3b8" />
            <rect x="62" y="79" width="14" height="7" rx="1.5" fill="#94a3b8" />
            <rect x="164" y="34" width="14" height="7" rx="1.5" fill="#94a3b8" />
            <rect x="164" y="79" width="14" height="7" rx="1.5" fill="#94a3b8" />
            <text x="56" y="40" textAnchor="end" fill={pinColor} fontSize="10" fontWeight="700" direction="ltr">1A</text>
            <text x="56" y="85" textAnchor="end" fill={pinColor} fontSize="10" fontWeight="700" direction="ltr">1B</text>
            <text x="184" y="40" textAnchor="start" fill={accent} fontSize="10" fontWeight="700" direction="ltr">2A</text>
            <text x="184" y="85" textAnchor="start" fill={accent} fontSize="10" fontWeight="700" direction="ltr">2B</text>
            <text x="120" y="122" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">
              6×6mm TACTILE • 1A-1B / 2A-2B
            </text>
          </g>
        );

      case 'matrix-psu':
        return (
          <g>
            <rect x="16" y="16" width="208" height="96" rx="8" fill="#334155" stroke="#94a3b8" strokeWidth="1.8" />
            {/* CH1 & CH2 Digital Readouts */}
            <rect x="26" y="25" width="84" height="40" rx="4" fill="#090d16" stroke="#475569" strokeWidth="1.2" />
            <rect x="118" y="25" width="84" height="40" rx="4" fill="#090d16" stroke="#475569" strokeWidth="1.2" />
            <text x="68" y="43" textAnchor="middle" fill="#34d399" fontSize="12" fontWeight="800" direction="ltr">05.00V</text>
            <text x="68" y="58" textAnchor="middle" fill="#fbbf24" fontSize="10" fontWeight="700" direction="ltr">0.000A CV</text>
            <text x="160" y="43" textAnchor="middle" fill="#38bdf8" fontSize="12" fontWeight="800" direction="ltr">12.00V</text>
            <text x="160" y="58" textAnchor="middle" fill="#fbbf24" fontSize="10" fontWeight="700" direction="ltr">0.000A CV</text>
            {/* Banana binding posts */}
            <circle cx="44" cy="92" r="7" fill="#dc2626" stroke="#fca5a5" strokeWidth="1.5" />
            <circle cx="68" cy="92" r="7" fill="#18181b" stroke="#94a3b8" strokeWidth="1.5" />
            <circle cx="96" cy="92" r="7" fill="#16a34a" stroke="#86efac" strokeWidth="1.5" />
            <circle cx="144" cy="92" r="7" fill="#dc2626" stroke="#fca5a5" strokeWidth="1.5" />
            <circle cx="168" cy="92" r="7" fill="#18181b" stroke="#94a3b8" strokeWidth="1.5" />
            <rect x="192" y="83" width="20" height="18" rx="3" fill="#0284c7" />
            <text x="120" y="129" textAnchor="middle" fill={accent} fontSize="10" fontWeight="700" direction="ltr">
              MATRIX MPS-3005H-3 • 3CH DC PSU
            </text>
          </g>
        );

      case 'aps-500x':
        return (
          <g>
            <rect x="16" y="18" width="208" height="94" rx="8" fill="#1e293b" stroke="#64748b" strokeWidth="1.8" />
            <rect x="26" y="28" width="112" height="52" rx="4" fill="#07131e" stroke="#38bdf8" strokeWidth="1.4" />
            <text x="82" y="48" textAnchor="middle" fill="#38bdf8" fontSize="13" fontWeight="800" direction="ltr">12.0 Vrms</text>
            <text x="82" y="66" textAnchor="middle" fill="#34d399" fontSize="10" fontWeight="700" direction="ltr">50.0 Hz • SINE</text>
            <circle cx="174" cy="48" r="14" fill="#334155" stroke="#94a3b8" strokeWidth="2" />
            <circle cx="160" cy="92" r="7" fill="#dc2626" stroke="#fca5a5" strokeWidth="1.5" />
            <circle cx="184" cy="92" r="7" fill="#2563eb" stroke="#93c5fd" strokeWidth="1.5" />
            <circle cx="206" cy="92" r="6" fill="#16a34a" stroke="#86efac" strokeWidth="1.5" />
            <text x="120" y="129" textAnchor="middle" fill={accent} fontSize="10" fontWeight="700" direction="ltr">
              APS-500X • AC SOURCE (L / N / PE)
            </text>
          </g>
        );

      case 'rolls-mu118':
        return (
          <g>
            {/* Protective Yellow Holster + Dark Meter Body */}
            <rect x="74" y="10" width="92" height="114" rx="12" fill="#eab308" stroke="#a16207" strokeWidth="2" />
            <rect x="82" y="16" width="76" height="102" rx="8" fill="#1e293b" />
            <rect x="90" y="23" width="60" height="24" rx="3" fill="#14532d" stroke="#22c55e" strokeWidth="1.2" />
            <text x="120" y="39" textAnchor="middle" fill="#bbf7d0" fontSize="11" fontWeight="800" direction="ltr">0.000 V</text>
            {/* Central Rotary Range Dial */}
            <circle cx="120" cy="70" r="16" fill="#334155" stroke="#94a3b8" strokeWidth="1.6" />
            <line x1="120" y1="70" x2="109" y2="61" stroke="#facc15" strokeWidth="3" strokeLinecap="round" />
            {/* Red / COM / A Probe Jacks */}
            <circle cx="98" cy="103" r="6" fill="#dc2626" stroke="#fca5a5" strokeWidth="1.4" />
            <circle cx="120" cy="103" r="6" fill="#090d16" stroke="#94a3b8" strokeWidth="1.4" />
            <circle cx="142" cy="103" r="6" fill="#dc2626" stroke="#fbbf24" strokeWidth="1.4" />
            <text x="64" y="106" textAnchor="end" fill="#ef4444" fontSize="9.5" fontWeight="700" direction="ltr">VΩ</text>
            <text x="176" y="106" textAnchor="start" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">COM</text>
          </g>
        );

      case 'cap-electrolytic':
        return (
          <g>
            <defs>
              <linearGradient id="elecBody" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#1e3a5f" />
                <stop offset="45%" stopColor="#172b47" />
                <stop offset="72%" stopColor="#0f1d33" />
                <stop offset="100%" stopColor="#264773" />
              </linearGradient>
            </defs>
            <rect x="103" y="88" width="4.5" height="36" rx="2" fill="#cbd5e1" />
            <rect x="132.5" y="88" width="4.5" height="27" rx="2" fill="#94a3b8" />
            <rect x="86" y="22" width="68" height="68" rx="6" fill="url(#elecBody)" stroke="#3b82f6" strokeWidth="1" />
            <ellipse cx="120" cy="24" rx="33" ry="6" fill="#cbd5e1" stroke="#64748b" strokeWidth="1" />
            <rect x="132" y="26" width="16" height="63" fill="#dbeafe" opacity="0.92" />
            <text x="140" y="45" textAnchor="middle" fill="#0f172a" fontSize="13" fontWeight="800" direction="ltr">-</text>
            <text x="140" y="62" textAnchor="middle" fill="#0f172a" fontSize="13" fontWeight="800" direction="ltr">-</text>
            <text x="140" y="79" textAnchor="middle" fill="#0f172a" fontSize="13" fontWeight="800" direction="ltr">-</text>
            <text x="108" y="55" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontWeight="700" direction="ltr">
              {device.defaultValue}
            </text>
            <text x="108" y="69" textAnchor="middle" fill="#93c5fd" fontSize="8.5" direction="ltr">
              {device.specs?.Voltage || '50V'}
            </text>
            <text x="72" y="114" textAnchor="end" fill="#ef4444" fontSize="11" fontWeight="700" direction="ltr">+ Anode (Long)</text>
            <text x="166" y="110" textAnchor="start" fill={accent} fontSize="11" fontWeight="700" direction="ltr">- Cathode</text>
          </g>
        );

      case 'cap-ceramic-disc':
        return (
          <g>
            <path d="M 104 82 L 104 116" stroke="#cbd5e1" strokeWidth="4.2" strokeLinecap="round" />
            <path d="M 136 82 L 136 116" stroke="#cbd5e1" strokeWidth="4.2" strokeLinecap="round" />
            <circle cx="120" cy="54" r="32" fill="#d97706" stroke="#92400e" strokeWidth="2" />
            <circle cx="114" cy="46" r="24" fill="#f59e0b" opacity="0.45" />
            <text x="120" y="59" textAnchor="middle" fill="#1c1917" fontSize="14" fontWeight="800" direction="ltr">
              {device.id.includes('22p') ? '22' : device.id.includes('10n') ? '103' : '104'}
            </text>
            <text x="86" y="120" textAnchor="end" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 1</text>
            <text x="154" y="120" textAnchor="start" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 2</text>
            <text x="120" y="16" textAnchor="middle" fill={muted} fontSize="10" direction="ltr">{device.packageName}</text>
          </g>
        );

      case 'cap-film-box':
        return (
          <g>
            <line x1="94" y1="86" x2="94" y2="118" stroke="#cbd5e1" strokeWidth="4.2" strokeLinecap="round" />
            <line x1="146" y1="86" x2="146" y2="118" stroke="#cbd5e1" strokeWidth="4.2" strokeLinecap="round" />
            <rect x="74" y="28" width="92" height="60" rx="5" fill="#eab308" stroke="#a16207" strokeWidth="2" />
            <rect x="78" y="31" width="84" height="8" rx="2" fill="rgba(255,255,255,0.35)" />
            <text x="120" y="56" textAnchor="middle" fill="#1e293b" fontSize="12" fontWeight="800" direction="ltr">
              {device.defaultValue}
            </text>
            <text x="120" y="72" textAnchor="middle" fill="#422006" fontSize="9.5" fontWeight="700" direction="ltr">
              MKP • {device.specs?.Voltage || '100V'}
            </text>
            <text x="94" y="131" textAnchor="middle" fill={pinColor} fontSize="10.5" fontWeight="700" direction="ltr">1</text>
            <text x="146" y="131" textAnchor="middle" fill={pinColor} fontSize="10.5" fontWeight="700" direction="ltr">2</text>
          </g>
        );

      case 'inductor-axial': {
        if (device.id === 'ind-family-aircore-rf') {
          return (
            <g>
              <path d="M 30 104 L 30 62 L 62 62" fill="none" stroke="#f59e0b" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M 178 62 L 210 62 L 210 104" fill="none" stroke="#f59e0b" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
              {[68, 84, 100, 116, 132, 148, 164].map((cx) => (
                <g key={cx}>
                  <ellipse cx={cx} cy="62" rx="10" ry="20" fill="none" stroke="#b45309" strokeWidth="4.8" />
                  <path d={`M ${cx - 5} 43 A 10 20 0 0 1 ${cx + 7} 79`} fill="none" stroke="#fbbf24" strokeWidth="2.4" strokeLinecap="round" />
                </g>
              ))}
              <text x="30" y="122" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 1</text>
              <text x="210" y="122" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 2</text>
              <text x="120" y="26" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700" direction="ltr">
                {device.defaultValue} • AIR-CORE COIL
              </text>
            </g>
          );
        }
        if (device.id === 'ind-family-ferrite-bead') {
          return (
            <g>
              <path d="M 32 104 L 32 62 L 208 62 L 208 104" fill="none" stroke="#cbd5e1" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="74" y="45" width="92" height="34" rx="7" fill="#334155" stroke="#64748b" strokeWidth="1.8" />
              <rect x="78" y="49" width="84" height="5" rx="2.5" fill="rgba(226,232,240,0.22)" />
              <rect x="78" y="71" width="84" height="4" rx="2" fill="rgba(15,23,42,0.45)" />
              <text x="32" y="122" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 1</text>
              <text x="208" y="122" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 2</text>
              <text x="120" y="28" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700" direction="ltr">
                {device.defaultValue} • FERRITE BEAD
              </text>
            </g>
          );
        }
        return (
          <g>
            {/* Axial tinned copper leads */}
            <path d="M 30 104 L 30 62 L 62 62" fill="none" stroke="#cbd5e1" strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M 178 62 L 210 62 L 210 104" fill="none" stroke="#cbd5e1" strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round" />
            {/* Solder end-cap collars */}
            <rect x="57" y="54" width="8" height="16" rx="2.5" fill="#94a3b8" stroke="#e2e8f0" strokeWidth="1" />
            <rect x="175" y="54" width="8" height="16" rx="2.5" fill="#94a3b8" stroke="#e2e8f0" strokeWidth="1" />
            {/* Sintered charcoal ferrite dumbbell bobbin flanges */}
            <rect x="64" y="40" width="14" height="44" rx="4" fill="#1e293b" stroke="#475569" strokeWidth="1.6" />
            <rect x="162" y="40" width="14" height="44" rx="4" fill="#1e293b" stroke="#475569" strokeWidth="1.6" />
            {/* Inner ferrite core drum */}
            <rect x="78" y="45" width="84" height="34" fill="#27272a" />
            {/* Gleaming multi-turn helical enameled copper winding */}
            {[82, 90, 98, 106, 114, 122, 130, 138, 146, 154].map((x) => (
              <g key={x}>
                <line x1={x} y1="43" x2={x + 4} y2="81" stroke="#b45309" strokeWidth="6.2" strokeLinecap="round" />
                <line x1={x} y1="43" x2={x + 4} y2="81" stroke="#f59e0b" strokeWidth="3.2" strokeLinecap="round" />
                <line x1={x + 0.5} y1="47" x2={x + 2} y2="57" stroke="#fde68a" strokeWidth="1.4" strokeLinecap="round" opacity="0.85" />
              </g>
            ))}
            {/* Subtle highlight on ferrite flanges */}
            <rect x="66" y="43" width="10" height="4" rx="2" fill="rgba(226,232,240,0.18)" />
            <rect x="164" y="43" width="10" height="4" rx="2" fill="rgba(226,232,240,0.18)" />
            <text x="30" y="122" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 1</text>
            <text x="210" y="122" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 2</text>
            <text x="120" y="25" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700" direction="ltr">
              {device.defaultValue} • {device.packageName}
            </text>
          </g>
        );
      }

      case 'inductor-drum':
        return (
          <g>
            <line x1="104" y1="90" x2="104" y2="118" stroke="#cbd5e1" strokeWidth="4.4" strokeLinecap="round" />
            <line x1="136" y1="90" x2="136" y2="118" stroke="#cbd5e1" strokeWidth="4.4" strokeLinecap="round" />
            <rect x="86" y="26" width="68" height="12" rx="4" fill="#334155" stroke="#64748b" strokeWidth="1.4" />
            <rect x="86" y="80" width="68" height="12" rx="4" fill="#334155" stroke="#64748b" strokeWidth="1.4" />
            <rect x="93" y="38" width="54" height="42" fill="#b45309" />
            {[42, 48, 54, 60, 66, 72, 77].map((y) => (
              <line key={y} x1="93" y1={y} x2="147" y2={y} stroke="#f59e0b" strokeWidth="2.4" />
            ))}
            <text x="120" y="17" textAnchor="middle" fill={accent} fontSize="11.5" fontWeight="700" direction="ltr">
              {device.defaultValue} • FERRITE DRUM
            </text>
            <text x="90" y="122" textAnchor="end" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 1</text>
            <text x="150" y="122" textAnchor="start" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 2</text>
          </g>
        );

      case 'inductor-toroid':
        return (
          <g>
            <line x1="100" y1="88" x2="100" y2="120" stroke="#f59e0b" strokeWidth="4.2" strokeLinecap="round" />
            <line x1="140" y1="88" x2="140" y2="120" stroke="#f59e0b" strokeWidth="4.2" strokeLinecap="round" />
            <circle cx="120" cy="58" r="32" fill="none" stroke="#334155" strokeWidth="18" />
            {[0, 24, 48, 72, 96, 120, 144, 168, 192, 216, 240, 264, 288, 312, 336].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const x1 = 120 + Math.cos(rad) * 21;
              const y1 = 58 + Math.sin(rad) * 21;
              const x2 = 120 + Math.cos(rad) * 42;
              const y2 = 58 + Math.sin(rad) * 42;
              return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#d97706" strokeWidth="3.5" strokeLinecap="round" />;
            })}
            <circle cx="120" cy="58" r="20" fill="var(--bg-preview, #0a1019)" />
            <text x="86" y="123" textAnchor="end" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 1</text>
            <text x="154" y="123" textAnchor="start" fill={pinColor} fontSize="11" fontWeight="700" direction="ltr">Pin 2</text>
            <text x="120" y="13" textAnchor="middle" fill={accent} fontSize="11" fontWeight="700" direction="ltr">
              {device.defaultValue} TOROID
            </text>
          </g>
        );

      case 'bjt-to92': {
        const pinLabels = device.pins.length === 3
          ? device.pins.map((p, idx) => `${idx + 1}:${p.shortLabel}`)
          : ['1:E', '2:B', '3:C'];
        return (
          <g>
            <rect x="48" y="22" width="80" height="50" rx="6" fill="#1e242d" stroke="#475569" strokeWidth="1.8" />
            <rect x="52" y="25" width="72" height="6" rx="2" fill="rgba(255,255,255,0.08)" />
            <text x="88" y="48" textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="700" direction="ltr">
              {device.partNumber}
            </text>
            <text x="88" y="62" textAnchor="middle" fill="#94a3b8" fontSize="8.5" direction="ltr">
              FLAT FACE
            </text>
            <rect x="57.75" y="72" width="4.5" height="34" rx="1.5" fill="#cbd5e1" />
            <rect x="85.75" y="72" width="4.5" height="34" rx="1.5" fill="#cbd5e1" />
            <rect x="113.75" y="72" width="4.5" height="34" rx="1.5" fill="#cbd5e1" />
            <text x="60" y="123" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="800" direction="ltr">{pinLabels[0]}</text>
            <text x="88" y="123" textAnchor="middle" fill={accent} fontSize="10" fontWeight="800" direction="ltr">{pinLabels[1]}</text>
            <text x="116" y="123" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="800" direction="ltr">{pinLabels[2]}</text>
            <g transform="translate(158, 24)">
              <rect x="0" y="0" width="68" height="66" rx="8" fill="rgba(148,163,184,0.08)" stroke={muted} strokeWidth="1" />
              <text x="34" y="14" textAnchor="middle" fill={muted} fontSize="8.5" fontWeight="700" direction="ltr">TOP VIEW</text>
              <path d="M 14 48 L 54 48 A 20 20 0 0 0 14 48 Z" fill="#1e242d" stroke="#64748b" strokeWidth="1.5" />
              <circle cx="22" cy="41" r="2.6" fill={pinColor} />
              <circle cx="34" cy="41" r="2.6" fill={accent} />
              <circle cx="46" cy="41" r="2.6" fill={pinColor} />
              <text x="34" y="60" textAnchor="middle" fill={muted} fontSize="8" direction="ltr">
                {device.pins.map((p) => p.shortLabel).join('  ') || 'E  B  C'}
              </text>
            </g>
          </g>
        );
      }

      case 'mosfet-to220': {
        const pinLabels = device.pins.length === 3
          ? device.pins.map((p, idx) => `${idx + 1}:${p.shortLabel}`)
          : ['1:G', '2:D', '3:S'];
        const tabPin = device.pins[1]?.shortLabel ?? 'D';
        return (
          <g>
            <rect x="80" y="10" width="80" height="28" rx="3" fill="#94a3b8" stroke="#cbd5e1" strokeWidth="1.4" />
            <circle cx="120" cy="23" r="7.5" fill="var(--bg-preview, #0a1019)" stroke="#475569" strokeWidth="1.6" />
            <text x="168" y="26" textAnchor="start" fill={muted} fontSize="9" fontWeight="700" direction="ltr">TAB = {tabPin}</text>
            <rect x="78" y="36" width="84" height="44" rx="3" fill="#181c22" stroke="#475569" strokeWidth="1.6" />
            <text x="120" y="56" textAnchor="middle" fill="#f1f5f9" fontSize="11.5" fontWeight="800" direction="ltr">
              {device.partNumber}
            </text>
            <text x="120" y="70" textAnchor="middle" fill="#94a3b8" fontSize="8.5" direction="ltr">
              {device.packageName}
            </text>
            <rect x="89.5" y="80" width="5" height="30" rx="1" fill="#cbd5e1" />
            <rect x="117.5" y="80" width="5" height="30" rx="1" fill="#cbd5e1" />
            <rect x="145.5" y="80" width="5" height="30" rx="1" fill="#cbd5e1" />
            <text x="92" y="126" textAnchor="middle" fill={accent} fontSize="10" fontWeight="800" direction="ltr">{pinLabels[0]}</text>
            <text x="120" y="126" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="800" direction="ltr">{pinLabels[1]}</text>
            <text x="148" y="126" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="800" direction="ltr">{pinLabels[2]}</text>
          </g>
        );
      }

      case 'breadboard-830':
      case 'breadboard-core-630':
      case 'breadboard-power-rail': {
        const isRail = device.physicalPreviewId === 'breadboard-power-rail';
        const isCore = device.physicalPreviewId === 'breadboard-core-630';
        const yTop = isRail ? 44 : isCore ? 34 : 20;
        const height = isRail ? 44 : isCore ? 66 : 94;
        return (
          <g>
            <rect x="18" y={yTop} width="204" height={height} rx="5" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="1.6" />
            <rect x="64" y={yTop - 4} width="16" height="4" rx="1" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
            <rect x="160" y={yTop - 4} width="16" height="4" rx="1" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
            <rect x="64" y={yTop + height} width="16" height="4" rx="1" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
            <rect x="160" y={yTop + height} width="16" height="4" rx="1" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
            {!isCore && (
              <>
                <line x1="28" y1={yTop + 10} x2="212" y2={yTop + 10} stroke="#dc2626" strokeWidth="2" />
                <line x1="28" y1={yTop + 19} x2="212" y2={yTop + 19} stroke="#2563eb" strokeWidth="2" />
              </>
            )}
            {!isRail && (
              <>
                <rect x="22" y={yTop + height / 2 - 4} width="196" height="8" rx="1.5" fill="#cbd5e1" />
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((c) => {
                  const x = 32 + c * 13.5;
                  return (
                    <g key={c} fill="#1e293b">
                      <rect x={x} y={yTop + (isCore ? 10 : 28)} width="3.5" height="3.5" rx="0.5" />
                      <rect x={x} y={yTop + (isCore ? 17 : 35)} width="3.5" height="3.5" rx="0.5" />
                      <rect x={x} y={yTop + (isCore ? 45 : 57)} width="3.5" height="3.5" rx="0.5" />
                      <rect x={x} y={yTop + (isCore ? 52 : 64)} width="3.5" height="3.5" rx="0.5" />
                    </g>
                  );
                })}
              </>
            )}
            {device.physicalPreviewId === 'breadboard-830' && (
              <>
                <line x1="28" y1={yTop + height - 18} x2="212" y2={yTop + height - 18} stroke="#dc2626" strokeWidth="2" />
                <line x1="28" y1={yTop + height - 9} x2="212" y2={yTop + height - 9} stroke="#2563eb" strokeWidth="2" />
              </>
            )}
            <text x="120" y="130" textAnchor="middle" fill={accent} fontSize="10" fontWeight="700" direction="ltr">
              {device.packageName} • 2.54 mm PITCH
            </text>
          </g>
        );
      }

      case 'rigol-ds1054z':
        return (
          <g>
            <rect x="14" y="16" width="212" height="98" rx="8" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.8" />
            <rect x="24" y="25" width="112" height="68" rx="4" fill="#0f172a" stroke="#334155" strokeWidth="1.6" />
            <line x1="28" y1="59" x2="132" y2="59" stroke="#facc15" strokeWidth="1.8" />
            <text x="80" y="37" textAnchor="middle" fill="#38bdf8" fontSize="8" fontWeight="700" direction="ltr">
              RIGOL DS1054Z • LIVE MNA
            </text>
            <circle cx="158" cy="40" r="8" fill="#334155" stroke="#94a3b8" strokeWidth="1.5" />
            <circle cx="186" cy="40" r="8" fill="#334155" stroke="#94a3b8" strokeWidth="1.5" />
            <circle cx="209" cy="40" r="6" fill="#334155" stroke="#94a3b8" strokeWidth="1.2" />
            <rect x="148" y="56" width="22" height="10" rx="2" fill="#16a34a" />
            <rect x="174" y="56" width="22" height="10" rx="2" fill="#0284c7" />
            <rect x="200" y="56" width="18" height="10" rx="2" fill="#f59e0b" />
            {[
              { x: 148, color: '#facc15', label: '1' },
              { x: 166, color: '#22d3ee', label: '2' },
              { x: 184, color: '#e879f9', label: '3' },
              { x: 202, color: '#3b82f6', label: '4' },
            ].map((bnc) => (
              <g key={bnc.label}>
                <circle cx={bnc.x} cy="92" r="6.5" fill="#1e293b" stroke={bnc.color} strokeWidth="2.2" />
                <circle cx={bnc.x} cy="92" r="2.2" fill="#e2e8f0" />
              </g>
            ))}
            <rect x="213" y="84" width="8" height="14" rx="1.5" fill="#facc15" />
            <text x="120" y="130" textAnchor="middle" fill={accent} fontSize="10" fontWeight="700" direction="ltr">
              4CH BNC • 1 kHz CAL LUG • DAW CONTROLS
            </text>
          </g>
        );

      // ==================== PHASE 5: 12 EMBEDDED & IoT PHYSICAL PINOUTS ====================
      case 'arduino-uno':
        return (
          <g>
            <rect x="28" y="18" width="184" height="96" rx="5" fill="#0e7490" stroke="#155e75" strokeWidth="2" />
            {/* USB-B & Barrel Jack */}
            <rect x="20" y="28" width="24" height="22" rx="2" fill="#cbd5e1" stroke="#475569" strokeWidth="1.4" />
            <rect x="20" y="82" width="24" height="18" rx="2" fill="#1e293b" stroke="#0f172a" strokeWidth="1.4" />
            {/* Top Digital Header D0..D13 */}
            <rect x="66" y="21" width="136" height="9" rx="1.5" fill="#111827" />
            {/* Bottom Power & Analog Header */}
            <rect x="82" y="102" width="120" height="9" rx="1.5" fill="#111827" />
            {/* ATmega328P DIP-28 */}
            <rect x="116" y="64" width="76" height="22" rx="2" fill="#1e293b" stroke="#475569" strokeWidth="1.2" />
            <text x="154" y="78" textAnchor="middle" fill="#cbd5e1" fontSize="7.5" fontWeight="700" direction="ltr">ATMEGA328P</text>
            {/* Status LEDs */}
            <circle cx="176" cy="46" r="3" fill="#22c55e" />
            <circle cx="102" cy="42" r="3" fill="#f59e0b" />
            <text x="134" y="38" textAnchor="middle" fill="#e0f2fe" fontSize="8" fontWeight="700" direction="ltr">SCL SDA AREF GND D13..D0</text>
            <text x="142" y="99" textAnchor="middle" fill="#fde68a" fontSize="8" fontWeight="700" direction="ltr">3V3 5V GND VIN A0..A5</text>
            <text x="120" y="130" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">
              ARDUINO UNO R3 • 32 FEMALE SOCKETS
            </text>
          </g>
        );

      case 'esp32-devkit':
        return (
          <g>
            <rect x="34" y="24" width="172" height="82" rx="5" fill="#111827" stroke="#334155" strokeWidth="1.8" />
            {/* RF Shield + PCB Antenna */}
            <rect x="140" y="36" width="44" height="58" rx="2" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.4" />
            <text x="162" y="68" textAnchor="middle" fill="#1e293b" fontSize="8" fontWeight="800" direction="ltr">ESP32</text>
            <path d="M 188 42 L 198 42 L 198 52 L 190 52 L 190 62 L 198 62 L 198 72 L 190 72" fill="none" stroke="#eab308" strokeWidth="1.8" />
            {/* Micro-USB & Buttons */}
            <rect x="28" y="54" width="16" height="22" rx="2" fill="#94a3b8" stroke="#475569" strokeWidth="1.2" />
            <rect x="48" y="42" width="10" height="8" rx="1.5" fill="#e2e8f0" />
            <rect x="48" y="80" width="10" height="8" rx="1.5" fill="#e2e8f0" />
            {/* 15 Top & 15 Bottom Pins */}
            {Array.from({ length: 15 }).map((_, i) => (
              <g key={i}>
                <circle cx={48 + i * 10} cy="29" r="2.2" fill="#facc15" />
                <circle cx={48 + i * 10} cy="101" r="2.2" fill="#facc15" />
              </g>
            ))}
            <text x="120" y="18" textAnchor="middle" fill={pinColor} fontSize="8.2" fontWeight="700" direction="ltr">ROW I: 3V3 GND D15 D2 D4 ... D21 D22 D23</text>
            <text x="120" y="130" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">
              ESP32 DEVKIT V1 • 0.9" SPAN (ROWS B &amp; I)
            </text>
          </g>
        );

      case 'rfid-rc522':
        return (
          <g>
            <rect x="46" y="16" width="148" height="92" rx="5" fill="#1d4ed8" stroke="#1e40af" strokeWidth="1.8" />
            {/* Concentric Spiral Antenna */}
            <rect x="114" y="26" width="70" height="72" rx="4" fill="none" stroke="#93c5fd" strokeWidth="1.6" />
            <rect x="122" y="34" width="54" height="56" rx="3" fill="none" stroke="#93c5fd" strokeWidth="1.4" />
            <rect x="130" y="42" width="38" height="40" rx="2" fill="none" stroke="#93c5fd" strokeWidth="1.2" />
            <rect x="74" y="48" width="22" height="22" rx="2" fill="#0f172a" stroke="#64748b" strokeWidth="1.2" />
            {Array.from({ length: 8 }).map((_, i) => (
              <circle key={i} cx="55" cy={26 + i * 10} r="2.4" fill="#facc15" />
            ))}
            <text x="120" y="128" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">
              RC522 13.56MHz • SDA SCK MOSI MISO IRQ GND RST 3V3
            </text>
          </g>
        );

      case 'dht22':
        return (
          <g>
            <rect x="82" y="16" width="76" height="72" rx="5" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="1.8" />
            {[30, 42, 54, 66].map((y) => (
              <line key={y} x1="94" y1={y} x2="146" y2={y} stroke="#cbd5e1" strokeWidth="4" strokeLinecap="round" />
            ))}
            <text x="120" y="83" textAnchor="middle" fill="#475569" fontSize="8.5" fontWeight="800" direction="ltr">AM2302 / DHT22</text>
            {[
              { x: 96, l: 'VCC', c: '#ef4444' },
              { x: 120, l: 'DATA', c: pinColor },
              { x: 144, l: 'GND', c: muted },
            ].map((p) => (
              <g key={p.l}>
                <rect x={p.x - 2} y="88" width="4" height="24" rx="1" fill="#cbd5e1" />
                <text x={p.x} y="126" textAnchor="middle" fill={p.c} fontSize="9.5" fontWeight="700" direction="ltr">{p.l}</text>
              </g>
            ))}
          </g>
        );

      case 'soil-moisture':
        return (
          <g>
            {/* Comparator PCB */}
            <rect x="34" y="34" width="84" height="58" rx="4" fill="#1d4ed8" stroke="#1e3a8a" strokeWidth="1.6" />
            <rect x="64" y="48" width="22" height="22" rx="2" fill="#38bdf8" stroke="#0284c7" strokeWidth="1.2" />
            <circle cx="75" cy="59" r="5" fill="#e2e8f0" />
            <circle cx="98" cy="48" r="3" fill="#ef4444" />
            <circle cx="98" cy="64" r="3" fill="#22c55e" />
            {/* Forked Soil Probe */}
            <path d="M 134 44 L 204 44 L 210 52 L 134 52 Z M 134 70 L 210 70 L 204 78 L 134 78 Z" fill="#d97706" stroke="#92400e" strokeWidth="1.4" />
            <rect x="118" y="46" width="18" height="30" rx="2" fill="#1e293b" />
            <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">
              LM393 SOIL SENSOR • VCC GND DO AO
            </text>
          </g>
        );

      case 'lcd-16x4':
        return (
          <g>
            <rect x="20" y="16" width="200" height="94" rx="5" fill="#15803d" stroke="#166534" strokeWidth="1.8" />
            {/* 16 top header pads */}
            {Array.from({ length: 16 }).map((_, i) => (
              <circle key={i} cx={38 + i * 10.5} cy="23" r="2.2" fill="#facc15" />
            ))}
            <rect x="30" y="32" width="180" height="68" rx="3" fill="#111827" stroke="#334155" strokeWidth="1.6" />
            <rect x="38" y="39" width="164" height="54" rx="2" fill="#84cc16" />
            <text x="120" y="55" textAnchor="middle" fill="#1a2e05" fontSize="9.5" fontWeight="800" direction="ltr">CIRCUITLOFT</text>
            <text x="120" y="69" textAnchor="middle" fill="#1a2e05" fontSize="8.5" fontWeight="700" direction="ltr">16×4 GREEN LCD</text>
            <text x="120" y="83" textAnchor="middle" fill="#365314" fontSize="8" fontWeight="700" direction="ltr">TEMP: 24.5C  48%</text>
            <text x="120" y="128" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">
              HD44780 16×4 • 16-PIN PARALLEL (VSS..K)
            </text>
          </g>
        );

      case 'oled-096':
        return (
          <g>
            <rect x="52" y="14" width="136" height="96" rx="5" fill="#1e3a8a" stroke="#1d4ed8" strokeWidth="1.8" />
            {[
              { x: 90, l: 'GND', c: muted },
              { x: 110, l: 'VCC', c: '#ef4444' },
              { x: 130, l: 'SCL', c: '#facc15' },
              { x: 150, l: 'SDA', c: accent },
            ].map((p) => (
              <g key={p.l}>
                <circle cx={p.x} cy="23" r="3" fill="#facc15" />
                <text x={p.x} y="10" textAnchor="middle" fill={p.c} fontSize="7.5" fontWeight="700" direction="ltr">{p.l}</text>
              </g>
            ))}
            <rect x="62" y="34" width="116" height="66" rx="3" fill="#020617" stroke="#334155" strokeWidth="1.5" />
            <rect x="66" y="38" width="108" height="12" fill="rgba(250,204,21,0.22)" />
            <text x="120" y="47" textAnchor="middle" fill="#facc15" fontSize="8" fontWeight="800" direction="ltr">SSD1306 I2C 0x3C</text>
            <text x="120" y="72" textAnchor="middle" fill="#38bdf8" fontSize="13" fontWeight="800" direction="ltr">24.5 °C</text>
            <text x="120" y="88" textAnchor="middle" fill="#7dd3fc" fontSize="8.5" fontWeight="700" direction="ltr">RH 48% • LIVE</text>
            <text x="120" y="128" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">
              0.96" OLED 128×64 • 4-PIN I2C
            </text>
          </g>
        );

      case 'hcsr04':
        return (
          <g>
            <rect x="34" y="24" width="172" height="66" rx="5" fill="#1d4ed8" stroke="#1e40af" strokeWidth="1.8" />
            {/* Left & Right Ultrasonic Cylinders */}
            <circle cx="76" cy="57" r="24" fill="#cbd5e1" stroke="#64748b" strokeWidth="2.2" />
            <circle cx="76" cy="57" r="15" fill="#475569" />
            <circle cx="164" cy="57" r="24" fill="#cbd5e1" stroke="#64748b" strokeWidth="2.2" />
            <circle cx="164" cy="57" r="15" fill="#475569" />
            <rect x="111" y="30" width="18" height="8" rx="3" fill="#e2e8f0" />
            <text x="120" y="64" textAnchor="middle" fill="#e0f2fe" fontSize="7.5" fontWeight="800" direction="ltr">HC-SR04</text>
            {[
              { x: 96, l: 'VCC', c: '#ef4444' },
              { x: 112, l: 'TRIG', c: accent },
              { x: 128, l: 'ECHO', c: pinColor },
              { x: 144, l: 'GND', c: muted },
            ].map((p) => (
              <g key={p.l}>
                <rect x={p.x - 1.5} y="90" width="3" height="18" fill="#facc15" />
                <text x={p.x} y="122" textAnchor="middle" fill={p.c} fontSize="7.5" fontWeight="700" direction="ltr">{p.l}</text>
              </g>
            ))}
          </g>
        );

      case 'pir-hcsr501':
        return (
          <g>
            <rect x="58" y="68" width="124" height="24" rx="4" fill="#15803d" stroke="#166534" strokeWidth="1.6" />
            {/* White Faceted Fresnel Dome */}
            <path d="M 76 68 A 44 42 0 0 1 164 68 Z" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.8" />
            <path d="M 94 68 A 26 28 0 0 1 146 68 M 120 26 L 120 68 M 88 46 L 152 46" fill="none" stroke="#cbd5e1" strokeWidth="1.1" />
            {[
              { x: 96, l: 'VCC', c: '#ef4444' },
              { x: 120, l: 'OUT', c: pinColor },
              { x: 144, l: 'GND', c: muted },
            ].map((p) => (
              <g key={p.l}>
                <rect x={p.x - 1.8} y="92" width="3.6" height="18" fill="#facc15" />
                <text x={p.x} y="125" textAnchor="middle" fill={p.c} fontSize="9.5" fontWeight="700" direction="ltr">{p.l}</text>
              </g>
            ))}
          </g>
        );

      case 'servo-sg90':
        return (
          <g>
            {/* Translucent Blue SG90 Body + Mounting Tabs */}
            <rect x="62" y="44" width="116" height="10" rx="2" fill="#2563eb" />
            <rect x="76" y="34" width="88" height="62" rx="4" fill="#3b82f6" fillOpacity="0.88" stroke="#1d4ed8" strokeWidth="1.8" />
            {/* White Servo Horn */}
            <circle cx="102" cy="30" r="10" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.6" />
            <rect x="102" y="24" width="46" height="12" rx="6" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.4" />
            <circle cx="102" cy="30" r="3.5" fill="#64748b" />
            <text x="120" y="72" textAnchor="middle" fill="#eff6ff" fontSize="10" fontWeight="800" direction="ltr">SG90 9g</text>
            {/* 3-Color Servo Cable */}
            <line x1="96" y1="96" x2="96" y2="112" stroke="#78350f" strokeWidth="4" />
            <line x1="120" y1="96" x2="120" y2="112" stroke="#ef4444" strokeWidth="4" />
            <line x1="144" y1="96" x2="144" y2="112" stroke="#f97316" strokeWidth="4" />
            <text x="96" y="126" textAnchor="middle" fill={muted} fontSize="8.5" fontWeight="700" direction="ltr">GND</text>
            <text x="120" y="126" textAnchor="middle" fill="#ef4444" fontSize="8.5" fontWeight="700" direction="ltr">VCC</text>
            <text x="144" y="126" textAnchor="middle" fill="#f97316" fontSize="8.5" fontWeight="700" direction="ltr">PWM</text>
          </g>
        );

      case 'relay-1ch':
        return (
          <g>
            <rect x="34" y="22" width="172" height="84" rx="5" fill="#1e293b" stroke="#475569" strokeWidth="1.8" />
            {/* Blue Songle Relay Cube */}
            <rect x="72" y="30" width="78" height="68" rx="4" fill="#2563eb" stroke="#1d4ed8" strokeWidth="1.8" />
            <text x="111" y="59" textAnchor="middle" fill="#eff6ff" fontSize="9.5" fontWeight="800" direction="ltr">SRD-05VDC</text>
            <text x="111" y="73" textAnchor="middle" fill="#bfdbfe" fontSize="8" fontWeight="700" direction="ltr">10A 250VAC</text>
            {/* Left Control Pins */}
            <rect x="40" y="42" width="14" height="4" fill="#facc15" />
            <rect x="40" y="62" width="14" height="4" fill="#facc15" />
            <rect x="40" y="82" width="14" height="4" fill="#facc15" />
            {/* Right Green Screw Terminal Block */}
            <rect x="164" y="32" width="34" height="64" rx="2" fill="#16a34a" stroke="#15803d" strokeWidth="1.5" />
            {[44, 64, 84].map((y, idx) => (
              <g key={y}>
                <circle cx="181" cy={y} r="5.5" fill="#cbd5e1" stroke="#475569" strokeWidth="1.2" />
                <text x="210" y={y + 3} fill={idx === 1 ? pinColor : accent} fontSize="8.5" fontWeight="700" direction="ltr">
                  {idx === 0 ? 'NO' : idx === 1 ? 'COM' : 'NC'}
                </text>
              </g>
            ))}
            <text x="120" y="126" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">
              1-CH 5V RELAY • IN/VCC/GND ↔ NO/COM/NC
            </text>
          </g>
        );

      case 'buzzer-5v':
        return (
          <g>
            <rect x="72" y="34" width="96" height="58" rx="5" fill="#1e3a8a" stroke="#1d4ed8" strokeWidth="1.6" />
            <circle cx="120" cy="60" r="26" fill="#0f172a" stroke="#475569" strokeWidth="2" />
            <circle cx="120" cy="60" r="6" fill="#334155" stroke="#94a3b8" strokeWidth="1.2" />
            <text x="103" y="49" fill="#f8fafc" fontSize="10" fontWeight="800" direction="ltr">+</text>
            <circle cx="156" cy="46" r="3" fill="#22c55e" />
            {[
              { x: 96, l: 'VCC', c: '#ef4444' },
              { x: 120, l: 'IO', c: pinColor },
              { x: 144, l: 'GND', c: muted },
            ].map((p) => (
              <g key={p.l}>
                <rect x={p.x - 1.8} y="92" width="3.6" height="18" fill="#facc15" />
                <text x={p.x} y="125" textAnchor="middle" fill={p.c} fontSize="9.5" fontWeight="700" direction="ltr">{p.l}</text>
              </g>
            ))}
          </g>
        );

      // ==================== PHASE 14: 16 NEW PHYSICAL PACKAGES & SCENE OBJECTS ====================
      case 'ic-dip14':
      case 'ic-dip16': {
        const is16 = device.physicalPreviewId === 'ic-dip16';
        const nSide = is16 ? 8 : 7;
        const bodyX = is16 ? 34 : 42;
        const bodyW = is16 ? 172 : 156;
        const step = bodyW / (nSide + 0.4);
        const startX = bodyX + step * 0.7;
        return (
          <g>
            <rect x={bodyX} y="34" width={bodyW} height="66" rx="5" fill="#181c22" stroke="#475569" strokeWidth="1.8" />
            {/* Pin-1 left semicircular notch + laser dot */}
            <path d={`M ${bodyX} 57 A 10 10 0 0 1 ${bodyX} 77`} fill="var(--bg-preview, #0a1019)" stroke="#64748b" strokeWidth="1.4" />
            <circle cx={bodyX + 13} cy="86" r="3.2" fill={accent} />
            <text x="120" y="65" textAnchor="middle" fill="#f1f5f9" fontSize="12" fontWeight="800" direction="ltr">
              {device.partNumber}
            </text>
            <text x="120" y="79" textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontWeight="700" direction="ltr">
              {is16 ? 'DIP-16 • CMOS MSI' : 'DIP-14 • 74HC CMOS'}
            </text>
            {Array.from({ length: nSide }, (_, i) => {
              const px = startX + i * step;
              const botPin = device.pins[i];
              const topPin = device.pins[nSide * 2 - 1 - i];
              return (
                <g key={i}>
                  <rect x={px - 3} y="20" width="6" height="14" rx="1" fill="#cbd5e1" />
                  <rect x={px - 3} y="100" width="6" height="14" rx="1" fill="#cbd5e1" />
                  <text x={px} y="15" textAnchor="middle" fill={accent} fontSize="6.8" fontWeight="700" direction="ltr">
                    {topPin?.shortLabel ?? nSide * 2 - i}
                  </text>
                  <text x={px} y="126" textAnchor="middle" fill={pinColor} fontSize="6.8" fontWeight="700" direction="ltr">
                    {botPin?.shortLabel ?? i + 1}
                  </text>
                </g>
              );
            })}
          </g>
        );
      }

      case 'display-7seg': {
        if (device.id === 'display-7seg-bcd4') {
          return (
            <g>
              {/* Compact 4-Pin BCD4-7SEG TIL311 / DCD_HEX Housing */}
              <rect x="74" y="14" width="92" height="84" rx="5" fill="#181c22" stroke="#475569" strokeWidth="2" />
              <rect x="81" y="20" width="78" height="62" rx="3" fill="#090d14" />
              {/* Glowing figure-8 */}
              <path d="M 107 28 L 133 28" stroke="#ef4444" strokeWidth="4.2" strokeLinecap="round" />
              <path d="M 136 32 L 136 48" stroke="#ef4444" strokeWidth="4.2" strokeLinecap="round" />
              <path d="M 136 54 L 136 70" stroke="#ef4444" strokeWidth="4.2" strokeLinecap="round" />
              <path d="M 107 74 L 133 74" stroke="#ef4444" strokeWidth="4.2" strokeLinecap="round" />
              <path d="M 104 54 L 104 70" stroke="#ef4444" strokeWidth="4.2" strokeLinecap="round" />
              <path d="M 104 32 L 104 48" stroke="#ef4444" strokeWidth="4.2" strokeLinecap="round" />
              <path d="M 107 51 L 133 51" stroke="#ef4444" strokeWidth="4.2" strokeLinecap="round" />
              {/* Integrated COB Decoder epoxy dot + bezel silkscreen */}
              <circle cx="92" cy="90" r="4" fill="#0f172a" stroke="#64748b" strokeWidth="1" />
              <text x="128" y="93" textAnchor="middle" fill="#cbd5e1" fontSize="7.5" fontWeight="800" direction="ltr">BCD-4 HEX</text>
              {/* 4 Inline Bottom Pins: A (1), B (2), C (4), D (8) */}
              {['A(1)', 'B(2)', 'C(4)', 'D(8)'].map((lbl, idx) => {
                const x = 87 + idx * 22;
                return (
                  <g key={lbl}>
                    <rect x={x - 2} y="98" width="4" height="16" fill="#cbd5e1" />
                    <text x={x} y="128" textAnchor="middle" fill={pinColor} fontSize="8" fontWeight="800" direction="ltr">{lbl}</text>
                  </g>
                );
              })}
            </g>
          );
        }
        return (
          <g>
            {/* 5161AS Dark Faceplate + 10 Breadboard Pins */}
            <rect x="68" y="22" width="104" height="90" rx="5" fill="#181c22" stroke="#475569" strokeWidth="2" />
            <rect x="74" y="28" width="92" height="78" rx="3" fill="#090d14" />
            {/* Glowing red figure-8 */}
            <path d="M 104 38 L 136 38" stroke="#ef4444" strokeWidth="4.8" strokeLinecap="round" />
            <path d="M 140 42 L 140 63" stroke="#ef4444" strokeWidth="4.8" strokeLinecap="round" />
            <path d="M 140 71 L 140 92" stroke="#ef4444" strokeWidth="4.8" strokeLinecap="round" />
            <path d="M 104 96 L 136 96" stroke="#ef4444" strokeWidth="4.8" strokeLinecap="round" />
            <path d="M 100 71 L 100 92" stroke="#ef4444" strokeWidth="4.8" strokeLinecap="round" />
            <path d="M 100 42 L 100 63" stroke="#ef4444" strokeWidth="4.8" strokeLinecap="round" />
            <path d="M 104 67 L 136 67" stroke="#ef4444" strokeWidth="4.8" strokeLinecap="round" />
            <circle cx="152" cy="96" r="3.4" fill="#ef4444" />
            {['g', 'f', 'COM', 'a', 'b'].map((lbl, idx) => {
              const x = 82 + idx * 19;
              return (
                <g key={`t-${lbl}`}>
                  <rect x={x - 2} y="14" width="4" height="8" fill="#cbd5e1" />
                  <text x={x} y="11" textAnchor="middle" fill={accent} fontSize="7.4" fontWeight="700" direction="ltr">{lbl}</text>
                </g>
              );
            })}
            {['e', 'd', 'COM', 'c', 'dp'].map((lbl, idx) => {
              const x = 82 + idx * 19;
              return (
                <g key={`b-${lbl}`}>
                  <rect x={x - 2} y="112" width="4" height="8" fill="#cbd5e1" />
                  <text x={x} y="131" textAnchor="middle" fill={pinColor} fontSize="7.4" fontWeight="700" direction="ltr">{lbl}</text>
                </g>
              );
            })}
          </g>
        );
      }

      case 'led-rgb':
        return (
          <g>
            {/* 4 RGB Leads (Common Cathode longest) */}
            <rect x="86" y="78" width="4" height="32" rx="1.5" fill="#cbd5e1" />
            <rect x="108" y="78" width="4" height="40" rx="1.5" fill="#f8fafc" />
            <rect x="130" y="78" width="4" height="32" rx="1.5" fill="#cbd5e1" />
            <rect x="152" y="78" width="4" height="26" rx="1.5" fill="#cbd5e1" />
            {/* Diffused Milky Dome with RGB Triad Glow */}
            <path d="M 92 74 L 92 44 A 28 28 0 0 1 148 44 L 148 74 Z" fill="#e2e8f0" fillOpacity="0.88" stroke="#94a3b8" strokeWidth="1.6" />
            <circle cx="108" cy="52" r="8" fill="#ef4444" opacity="0.55" />
            <circle cx="120" cy="44" r="8" fill="#22c55e" opacity="0.55" />
            <circle cx="132" cy="52" r="8" fill="#3b82f6" opacity="0.55" />
            <rect x="86" y="72" width="68" height="7" rx="2" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.2" />
            <text x="88" y="124" textAnchor="middle" fill="#ef4444" fontSize="9.5" fontWeight="800" direction="ltr">R</text>
            <text x="110" y="130" textAnchor="middle" fill={accent} fontSize="9" fontWeight="800" direction="ltr">GND</text>
            <text x="132" y="124" textAnchor="middle" fill="#22c55e" fontSize="9.5" fontWeight="800" direction="ltr">G</text>
            <text x="154" y="124" textAnchor="middle" fill="#3b82f6" fontSize="9.5" fontWeight="800" direction="ltr">B</text>
            <text x="120" y="14" textAnchor="middle" fill={muted} fontSize="9" fontWeight="700" direction="ltr">5mm RGB LED • COMMON CATHODE</text>
          </g>
        );

      case 'sensor-ldr':
        return (
          <g>
            <rect x="102" y="84" width="4.2" height="34" rx="1.5" fill="#cbd5e1" />
            <rect x="133.8" y="84" width="4.2" height="34" rx="1.5" fill="#cbd5e1" />
            {/* Ceramic Disc + Serpentine Red-Brown CdS Track */}
            <circle cx="120" cy="54" r="32" fill="#fef3c7" stroke="#d97706" strokeWidth="2.4" />
            <path
              d="M 98 44 L 142 44 M 142 50 L 98 50 M 98 56 L 142 56 M 142 62 L 98 62 M 98 68 L 142 68"
              stroke="#b45309"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <text x="120" y="15" textAnchor="middle" fill={accent} fontSize="10" fontWeight="800" direction="ltr">GL5528 CdS PHOTORESISTOR</text>
            <text x="104" y="131" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">1</text>
            <text x="136" y="131" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">2</text>
          </g>
        );

      case 'sensor-ntc':
        return (
          <g>
            <rect x="104" y="80" width="4" height="38" rx="1.5" fill="#cbd5e1" />
            <rect x="132" y="80" width="4" height="38" rx="1.5" fill="#cbd5e1" />
            {/* Glossy Black Epoxy Thermistor Bead */}
            <ellipse cx="120" cy="58" rx="22" ry="26" fill="#0f172a" stroke="#475569" strokeWidth="2" />
            <ellipse cx="112" cy="48" rx="6" ry="10" fill="rgba(255,255,255,0.22)" />
            <text x="120" y="18" textAnchor="middle" fill={accent} fontSize="10" fontWeight="800" direction="ltr">MF52-103 • 10kΩ NTC (B=3950K)</text>
            <text x="106" y="131" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">1</text>
            <text x="134" y="131" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="700" direction="ltr">2</text>
          </g>
        );

      case 'reg-lm7805':
        return (
          <g>
            {/* Silver TO-220 Aluminum Heatsink Tab + Mounting Hole */}
            <rect x="86" y="14" width="68" height="28" rx="3" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.6" />
            <circle cx="120" cy="27" r="7" fill="var(--bg-preview, #0a1019)" stroke="#64748b" strokeWidth="1.4" />
            {/* Black Epoxy TO-220 Body */}
            <rect x="84" y="42" width="72" height="46" rx="3" fill="#181c22" stroke="#475569" strokeWidth="1.8" />
            <text x="120" y="63" textAnchor="middle" fill="#f8fafc" fontSize="11.5" fontWeight="800" direction="ltr">LM7805CT</text>
            <text x="120" y="77" textAnchor="middle" fill="#34d399" fontSize="9" fontWeight="700" direction="ltr">+5V • 1.5A</text>
            {/* 3 Leads: IN, GND, OUT */}
            <rect x="93" y="88" width="5" height="26" fill="#cbd5e1" />
            <rect x="117.5" y="88" width="5" height="26" fill="#94a3b8" />
            <rect x="142" y="88" width="5" height="26" fill="#cbd5e1" />
            <text x="95" y="128" textAnchor="middle" fill="#ef4444" fontSize="9.5" fontWeight="800" direction="ltr">1:IN</text>
            <text x="120" y="128" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="800" direction="ltr">2:GND</text>
            <text x="145" y="128" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="800" direction="ltr">3:OUT</text>
          </g>
        );

      case 'battery-box-dc':
        return (
          <g>
            {/* Closed Matte-Black AA-Style Battery Pack Box (no visible cells inside!) */}
            <rect x="46" y="34" width="148" height="72" rx="7" fill="#181e28" stroke="#475569" strokeWidth="1.8" />
            {/* Sliding Cover Lid Seam + Thumb Grip Ridges */}
            <rect x="54" y="42" width="102" height="56" rx="4" fill="#232b38" stroke="#64748b" strokeWidth="1.2" />
            <line x1="78" y1="54" x2="78" y2="86" stroke="#475569" strokeWidth="2.2" strokeLinecap="round" />
            <line x1="86" y1="54" x2="86" y2="86" stroke="#475569" strokeWidth="2.2" strokeLinecap="round" />
            <line x1="94" y1="54" x2="94" y2="86" stroke="#475569" strokeWidth="2.2" strokeLinecap="round" />
            <line x1="102" y1="54" x2="102" y2="86" stroke="#475569" strokeWidth="2.2" strokeLinecap="round" />
            {/* Adjustable Voltage Stamp */}
            <text x="128" y="68" textAnchor="middle" fill="#38bdf8" fontSize="13" fontWeight="900" direction="ltr">
              {overrideOhms !== undefined ? `${Number(overrideOhms.toFixed(2))} V` : device.defaultValue || '10 V'}
            </text>
            <text x="128" y="83" textAnchor="middle" fill="#94a3b8" fontSize="8" fontWeight="700" direction="ltr">
              V DC
            </text>
            {/* Red (+) and Black (-) Socket Terminals on Right Deck */}
            <circle cx="174" cy="54" r="8" fill="#dc2626" stroke="#fca5a5" strokeWidth="1.4" />
            <circle cx="174" cy="54" r="3.2" fill="#e2e8f0" />
            <text x="174" y="40" textAnchor="middle" fill="#f87171" fontSize="11" fontWeight="900" direction="ltr">+</text>
            <circle cx="174" cy="86" r="8" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.4" />
            <circle cx="174" cy="86" r="3.2" fill="#e2e8f0" />
            <text x="174" y="103" textAnchor="middle" fill={muted} fontSize="12" fontWeight="900" direction="ltr">−</text>
            <text x="120" y="131" textAnchor="middle" fill={muted} fontSize="9" direction="ltr">
              V DC SOURCE • 0.1–100 V • R_int = 0.25 Ω
            </text>
          </g>
        );

      case 'battery-9v':
        return (
          <g>
            {/* Top Snap Terminals */}
            <circle cx="102" cy="20" r="7" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.6" />
            <polygon points="132,14 144,14 147,20 144,26 132,26 129,20" fill="#94a3b8" stroke="#475569" strokeWidth="1.4" />
            {/* 9V Copper-Top / Black Rectangular Can */}
            <rect x="78" y="26" width="84" height="22" rx="4" fill="#d97706" stroke="#f59e0b" strokeWidth="1.4" />
            <rect x="78" y="46" width="84" height="72" rx="4" fill="#181c22" stroke="#475569" strokeWidth="1.6" />
            <text x="120" y="78" textAnchor="middle" fill="#f8fafc" fontSize="18" fontWeight="900" direction="ltr">9V</text>
            <text x="120" y="96" textAnchor="middle" fill="#fbbf24" fontSize="9" fontWeight="700" direction="ltr">6F22 ALKALINE</text>
            <text x="64" y="24" textAnchor="end" fill="#ef4444" fontSize="11" fontWeight="800" direction="ltr">+</text>
            <text x="176" y="24" textAnchor="start" fill={accent} fontSize="12" fontWeight="800" direction="ltr">−</text>
            <text x="120" y="131" textAnchor="middle" fill={muted} fontSize="9" direction="ltr">PP3 9.0 V • R_int = 1.5 Ω</text>
          </g>
        );

      case 'switch-slide':
        return (
          <g>
            {/* Metallic Slide Switch Housing + Black Slider Knob */}
            <rect x="92" y="26" width="22" height="20" rx="2" fill="#181c22" stroke="#475569" strokeWidth="1.6" />
            <rect x="64" y="46" width="112" height="40" rx="4" fill="#94a3b8" stroke="#475569" strokeWidth="1.8" />
            <rect x="76" y="54" width="88" height="24" rx="2" fill="#334155" />
            <rect x="86" y="86" width="5" height="26" fill="#cbd5e1" />
            <rect x="117.5" y="86" width="5" height="26" fill="#38bdf8" />
            <rect x="149" y="86" width="5" height="26" fill="#cbd5e1" />
            <text x="88" y="126" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="800" direction="ltr">1 (L)</text>
            <text x="120" y="126" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="800" direction="ltr">COM</text>
            <text x="152" y="126" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="800" direction="ltr">2 (R)</text>
            <text x="120" y="16" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">SS12D00 SPDT SLIDE SWITCH</text>
          </g>
        );

      case 'switch-dip4':
        return (
          <g>
            {/* Classic Red 4-Bit DIP Switch Housing + White Sliders */}
            <rect x="52" y="30" width="136" height="72" rx="5" fill="#dc2626" stroke="#991b1b" strokeWidth="2" />
            <text x="64" y="44" fill="#fef2f2" fontSize="8" fontWeight="800" direction="ltr">ON</text>
            {[0, 1, 2, 3].map((idx) => {
              const x = 76 + idx * 29;
              return (
                <g key={idx}>
                  <rect x={x - 7} y="49" width="14" height="32" rx="2" fill="#450a0a" />
                  <rect x={x - 5.5} y={idx % 2 === 0 ? 52 : 66} width="11" height="12" rx="1.5" fill="#f8fafc" />
                  <text x={x} y="95" textAnchor="middle" fill="#fef2f2" fontSize="8.5" fontWeight="800" direction="ltr">{idx + 1}</text>
                  <rect x={x - 2} y="18" width="4" height="12" fill="#cbd5e1" />
                  <rect x={x - 2} y="102" width="4" height="12" fill="#cbd5e1" />
                </g>
              );
            })}
            <text x="120" y="128" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">
              DS-04 4-BIT DIP • STRADDLES E / F
            </text>
          </g>
        );

      case 'motor-dc':
        return (
          <g>
            {/* Spinning Shaft + 2-Tone Indicator Disc on Right */}
            <rect x="174" y="61" width="32" height="6" rx="2" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.2" />
            <rect x="186" y="47" width="8" height="17" rx="2" fill="#ef4444" stroke="#991b1b" strokeWidth="1" />
            <rect x="186" y="64" width="8" height="17" rx="2" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1" />
            <rect x="164" y="54" width="12" height="20" rx="2" fill="#d97706" />
            {/* Brushed Steel Cylindrical Motor Can + Rear White Endbell */}
            <rect x="60" y="34" width="106" height="60" rx="10" fill="#94a3b8" stroke="#475569" strokeWidth="2" />
            <rect x="66" y="40" width="94" height="8" rx="4" fill="rgba(255,255,255,0.35)" />
            <rect x="46" y="38" width="18" height="52" rx="4" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="1.5" />
            {/* Rear Copper +/- Tabs */}
            <rect x="34" y="48" width="12" height="5" fill="#d97706" />
            <rect x="34" y="75" width="12" height="5" fill="#d97706" />
            <text x="26" y="53" textAnchor="end" fill="#ef4444" fontSize="11" fontWeight="800" direction="ltr">+</text>
            <text x="26" y="81" textAnchor="end" fill={accent} fontSize="12" fontWeight="800" direction="ltr">−</text>
            <text x="114" y="72" textAnchor="middle" fill="#0f172a" fontSize="11.5" fontWeight="800" direction="ltr">FA-130 6V</text>
            <text x="120" y="118" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">
              BRUSHED DC MOTOR • ~12,000 RPM
            </text>
          </g>
        );

      case 'motor-gearbox':
        return (
          <g>
            {/* Iconic Yellow TT 1:48 Gearbox + Silver Rear Motor + Striped Encoder Wheel */}
            <rect x="148" y="42" width="46" height="44" rx="6" fill="#94a3b8" stroke="#475569" strokeWidth="1.8" />
            <rect x="192" y="46" width="10" height="36" rx="3" fill="#f1f5f9" />
            <rect x="202" y="52" width="10" height="4" fill="#d97706" />
            <rect x="202" y="72" width="10" height="4" fill="#d97706" />
            <rect x="48" y="32" width="104" height="64" rx="8" fill="#facc15" stroke="#b45309" strokeWidth="2.2" />
            <circle cx="88" cy="64" r="22" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
            <path d="M 88 64 L 88 44 A 20 20 0 0 1 108 64 Z" fill="#facc15" />
            <path d="M 88 64 L 88 84 A 20 20 0 0 1 68 64 Z" fill="#f8fafc" />
            <line x1="88" y1="64" x2="88" y2="45" stroke="#ef4444" strokeWidth="4" strokeLinecap="round" />
            <text x="120" y="118" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">
              TT 1:48 GEARED MOTOR • 200 RPM
            </text>
          </g>
        );

      case 'motor-stepper':
        return (
          <g>
            {/* 28BYJ-48 Cylindrical Steel Can + Blue Wire Box + Top Angle Dial & Red Pointer */}
            <rect x="44" y="58" width="152" height="12" rx="4" fill="#94a3b8" stroke="#475569" strokeWidth="1.4" />
            <circle cx="120" cy="64" r="36" fill="#cbd5e1" stroke="#475569" strokeWidth="2.2" />
            <rect x="150" y="48" width="24" height="32" rx="4" fill="#2563eb" stroke="#1e40af" strokeWidth="1.6" />
            <circle cx="110" cy="64" r="18" fill="#f8fafc" stroke="#334155" strokeWidth="1.8" />
            <line x1="110" y1="64" x2="110" y2="42" stroke="#ef4444" strokeWidth="4" strokeLinecap="round" />
            <circle cx="110" cy="64" r="5" fill="#d97706" />
            <text x="120" y="118" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">
              28BYJ-48 5V 4-PHASE STEPPER
            </text>
          </g>
        );

      case 'motor-bldc-fan':
        return (
          <g>
            {/* 40x40 Matte Black BLDC Cooling Fan + 7 Curved Blades & Cyan Hub Stripe */}
            <rect x="74" y="20" width="92" height="92" rx="10" fill="#1e293b" stroke="#0f172a" strokeWidth="2.4" />
            <circle cx="120" cy="66" r="36" fill="#0f172a" stroke="#334155" strokeWidth="2" />
            {[0, 51, 102, 154, 205, 257, 308].map((deg, idx) => (
              <line
                key={idx}
                x1="120"
                y1="66"
                x2={120 + Math.cos((deg * Math.PI) / 180) * 32}
                y2={66 + Math.sin((deg * Math.PI) / 180) * 32}
                stroke={idx === 0 ? '#22d3ee' : '#475569'}
                strokeWidth="7"
                strokeLinecap="round"
              />
            ))}
            <circle cx="120" cy="66" r="13" fill="#1e293b" stroke="#22d3ee" strokeWidth="2" />
            <line x1="120" y1="66" x2="120" y2="55" stroke="#f8fafc" strokeWidth="3" strokeLinecap="round" />
            <text x="120" y="126" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">
              {device.id === 'fan-mini-2010-5v'
                ? '5V 20×20 MICRO FAN • 9,500 RPM'
                : device.id === 'fan-mini-3010-5v'
                  ? '5V 30×30 MINI FAN • 7,500 RPM'
                  : '12V 40×40 BLDC FAN • 6,000 RPM'}
            </text>
          </g>
        );

      case 'cooling-pad-to220':
        return (
          <g>
            {/* Extruded Black Aluminum TO-220 Heatsink + Sky-Blue Silicone Thermal Pad + M3 Screw */}
            <rect x="76" y="20" width="88" height="88" rx="6" fill="#1e293b" stroke="#0f172a" strokeWidth="2.4" />
            {[84, 96, 108, 120, 132, 144, 156].map((fx) => (
              <rect key={fx} x={fx - 2.5} y="24" width="5" height="80" rx="1.5" fill="#334155" stroke="#475569" strokeWidth="0.8" />
            ))}
            {/* Sky-blue 6 W/m·K silicone cooling pad */}
            <rect x="92" y="34" width="56" height="62" rx="4" fill="#38bdf8" fillOpacity="0.85" stroke="#0284c7" strokeWidth="1.8" />
            {/* Stainless M3 mounting screw & nylon washer */}
            <circle cx="120" cy="48" r="8.5" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.6" />
            <path d="M 116 48 L 124 48 M 120 44 L 120 52" stroke="#334155" strokeWidth="1.8" strokeLinecap="round" />
            <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">
              TO-220 HEATSINK + COOLING PAD • 11 °C/W
            </text>
          </g>
        );

      case 'cooling-pad-board':
        return (
          <g>
            {/* Board-Sized 80x55mm 15-Fin Aluminum Cooling Plate + Grid-Scored Blue Thermal Deck */}
            <rect x="34" y="24" width="172" height="82" rx="8" fill="#475569" stroke="#1e293b" strokeWidth="2.4" />
            {[32, 42, 52, 62, 72, 82, 92, 98].map((fy) => (
              <line key={fy} x1="38" y1={fy} x2="202" y2={fy} stroke="#94a3b8" strokeWidth="1.8" opacity="0.55" />
            ))}
            {/* Sky-blue silicone thermal pad */}
            <rect x="48" y="33" width="144" height="64" rx="5" fill="#38bdf8" fillOpacity="0.86" stroke="#0284c7" strokeWidth="1.8" />
            {[78, 108, 138, 168].map((gx) => (
              <line key={gx} x1={gx} y1="35" x2={gx} y2="95" stroke="#0369a1" strokeWidth="1" opacity="0.45" />
            ))}
            {[54, 76].map((gy) => (
              <line key={gy} x1="50" y1={gy} x2="190" y2={gy} stroke="#0369a1" strokeWidth="1" opacity="0.45" />
            ))}
            {/* 4 Brass Fan-Mount Standoffs */}
            {[[42, 32], [198, 32], [42, 98], [198, 98]].map(([cx, cy], i) => (
              <g key={i}>
                <circle cx={cx} cy={cy} r="4.8" fill="#eab308" stroke="#854d0e" strokeWidth="1.2" />
                <circle cx={cx} cy={cy} r="2.1" fill="#0f172a" />
              </g>
            ))}
            <text x="120" y="124" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">
              80×55mm BOARD COOLING PAD • 3.2 °C/W
            </text>
          </g>
        );

      case 'scene-cube':
      case 'scene-cuboid':
      case 'scene-sphere':
      case 'scene-cylinder':
      case 'scene-wall':
      case 'scene-light-candle':
      case 'scene-light-cursor': {
        const shapeId = device.physicalPreviewId;
        const isLightObj =
          shapeId === 'scene-light-candle' || shapeId === 'scene-light-cursor';
        return (
          <g>
            {/* Workbench shadow / light pool ellipse */}
            <ellipse
              cx="120"
              cy="108"
              rx="54"
              ry="10"
              fill={
                shapeId === 'scene-light-candle'
                  ? 'rgba(251,191,36,0.22)'
                  : shapeId === 'scene-light-cursor'
                    ? 'rgba(125,211,252,0.28)'
                    : 'rgba(15,23,42,0.38)'
              }
            />
            {shapeId === 'scene-light-candle' && (
              <g>
                {/* Warm radial glow */}
                <circle cx="120" cy="36" r="24" fill="rgba(255,179,71,0.24)" />
                {/* Turned brass saucer & ring handle */}
                <ellipse cx="120" cy="100" rx="34" ry="8" fill="#b45309" stroke="#f59e0b" strokeWidth="1.5" />
                <ellipse cx="120" cy="97" rx="31" ry="6.5" fill="#d4a24c" stroke="#fbbf24" strokeWidth="1.2" />
                <circle cx="154" cy="95" r="6" fill="none" stroke="#d4a24c" strokeWidth="2.4" />
                {/* Ivory wax pillar */}
                <rect x="103" y="54" width="34" height="44" rx="4" fill="#fef3c7" stroke="#d97706" strokeWidth="1.4" />
                <ellipse cx="120" cy="54" rx="17" ry="4" fill="#fde68a" stroke="#d97706" strokeWidth="1.1" />
                {/* Wick + dual-layer teardrop flame */}
                <line x1="120" y1="54" x2="120" y2="46" stroke="#1c1917" strokeWidth="2" strokeLinecap="round" />
                <path d="M 120 18 C 129 30, 129 44, 120 47 C 111 44, 111 30, 120 18 Z" fill="#fb923c" opacity="0.92" />
                <path d="M 120 26 C 125 34, 124 43, 120 45 C 116 43, 115 34, 120 26 Z" fill="#fffbeb" />
              </g>
            )}
            {shapeId === 'scene-light-cursor' && (
              <g>
                {/* Soft volumetric downward light cone */}
                <polygon points="104,58 134,58 164,108 76,108" fill="rgba(125,211,252,0.22)" stroke="rgba(186,230,253,0.45)" strokeWidth="1" strokeDasharray="3 3" />
                {/* Angled lab anodized aluminum penlight */}
                <g transform="translate(120, 56) rotate(22)">
                  <rect x="-10" y="-44" width="20" height="36" rx="4" fill="#334155" stroke="#94a3b8" strokeWidth="1.5" />
                  <rect x="-11" y="-10" width="22" height="10" rx="2" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.3" />
                  <ellipse cx="0" cy="1" rx="9" ry="3.5" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1.4" />
                  <rect x="-7" y="-50" width="14" height="7" rx="2" fill="#0f172a" stroke="#475569" strokeWidth="1.2" />
                  <line x1="11" y1="-38" x2="11" y2="-16" stroke="#e2e8f0" strokeWidth="2.2" strokeLinecap="round" />
                </g>
              </g>
            )}
            {shapeId === 'scene-cube' && (
              <g>
                <polygon points="120,24 164,45 120,66 76,45" fill="#7dd3fc" stroke="#0284c7" strokeWidth="1.6" />
                <polygon points="76,45 120,66 120,106 76,85" fill="#38bdf8" stroke="#0284c7" strokeWidth="1.6" />
                <polygon points="164,45 120,66 120,106 164,85" fill="#0284c7" stroke="#0369a1" strokeWidth="1.6" />
              </g>
            )}
            {shapeId === 'scene-cuboid' && (
              <g>
                <polygon points="120,34 176,52 120,70 64,52" fill="#fcd34d" stroke="#d97706" strokeWidth="1.6" />
                <polygon points="64,52 120,70 120,104 64,86" fill="#f59e0b" stroke="#b45309" strokeWidth="1.6" />
                <polygon points="176,52 120,70 120,104 176,86" fill="#b45309" stroke="#92400e" strokeWidth="1.6" />
              </g>
            )}
            {shapeId === 'scene-sphere' && (
              <g>
                <defs>
                  <radialGradient id="sphereGrad" cx="35%" cy="30%" r="65%">
                    <stop offset="0%" stopColor="#fbcfe8" />
                    <stop offset="55%" stopColor="#ec4899" />
                    <stop offset="100%" stopColor="#831843" />
                  </radialGradient>
                </defs>
                <circle cx="120" cy="66" r="38" fill="url(#sphereGrad)" stroke="#be185d" strokeWidth="1.5" />
              </g>
            )}
            {shapeId === 'scene-cylinder' && (
              <g>
                <rect x="86" y="34" width="68" height="66" fill="#22c55e" stroke="#15803d" strokeWidth="1.6" />
                <ellipse cx="120" cy="34" rx="34" ry="10" fill="#86efac" stroke="#15803d" strokeWidth="1.6" />
                <ellipse cx="120" cy="100" rx="34" ry="10" fill="#16a34a" stroke="#15803d" strokeWidth="1.6" />
              </g>
            )}
            {shapeId === 'scene-wall' && (
              <g>
                <polygon points="66,30 162,22 174,28 78,36" fill="#cbd5e1" stroke="#475569" strokeWidth="1.4" />
                <polygon points="78,36 174,28 174,98 78,106" fill="#94a3b8" stroke="#475569" strokeWidth="1.6" />
                <polygon points="66,30 78,36 78,106 66,100" fill="#64748b" stroke="#334155" strokeWidth="1.4" />
              </g>
            )}
            <text x="120" y="128" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">
              {device.partNumber} • {isLightObj ? '3D OPTICAL SOURCE' : 'RAYCAST TARGET'}
            </text>
          </g>
        );
      }

      case 'resistor-shunt-kelvin':
        return (
          <g>
            {/* Dark Breakout Base + Manganin Shunt Strip */}
            <rect x="48" y="34" width="144" height="50" rx="5" fill="#1e293b" stroke="#475569" strokeWidth="1.6" />
            <rect x="62" y="46" width="116" height="24" rx="2" fill="#b45309" stroke="#f59e0b" strokeWidth="1.4" />
            <text x="120" y="62" textAnchor="middle" fill="#fef3c7" fontSize="10" fontWeight="800" direction="ltr">
              KELVIN SHUNT • {device.defaultValue}
            </text>
            {[
              { x: 68, l: 'F+', c: '#ef4444' },
              { x: 102, l: 'S+', c: accent },
              { x: 138, l: 'S−', c: accent },
              { x: 172, l: 'F−', c: pinColor },
            ].map((p) => (
              <g key={p.l}>
                <rect x={p.x - 2.5} y="84" width="5" height="26" rx="1" fill="#cbd5e1" />
                <text x={p.x} y="124" textAnchor="middle" fill={p.c} fontSize="10" fontWeight="800" direction="ltr">{p.l}</text>
              </g>
            ))}
            <text x="120" y="21" textAnchor="middle" fill={muted} fontSize="9.5" fontWeight="700" direction="ltr">
              4-TERMINAL MANGANIN SHUNT (3W)
            </text>
          </g>
        );

      case 'inductor-cmc':
        return (
          <g>
            <rect x="58" y="72" width="124" height="20" rx="4" fill="#1e293b" stroke="#475569" strokeWidth="1.4" />
            <circle cx="120" cy="48" r="28" fill="none" stroke="#334155" strokeWidth="14" />
            {[-65, -45, -25, -5, 15].map((deg) => {
              const rad = ((deg - 90) * Math.PI) / 180;
              return (
                <line
                  key={`l-${deg}`}
                  x1={120 + Math.cos(rad) * 19}
                  y1={48 + Math.sin(rad) * 19}
                  x2={120 + Math.cos(rad) * 36}
                  y2={48 + Math.sin(rad) * 36}
                  stroke="#d97706"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                />
              );
            })}
            {[165, 185, 205, 225, 245].map((deg) => {
              const rad = ((deg - 90) * Math.PI) / 180;
              return (
                <line
                  key={`r-${deg}`}
                  x1={120 + Math.cos(rad) * 19}
                  y1={48 + Math.sin(rad) * 19}
                  x2={120 + Math.cos(rad) * 36}
                  y2={48 + Math.sin(rad) * 36}
                  stroke="#f59e0b"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                />
              );
            })}
            {[
              { x: 74, l: '1A' },
              { x: 104, l: '2A' },
              { x: 136, l: '1B' },
              { x: 166, l: '2B' },
            ].map((p) => (
              <g key={p.l}>
                <rect x={p.x - 2.2} y="92" width="4.4" height="20" rx="1" fill="#cbd5e1" />
                <text x={p.x} y="125" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="800" direction="ltr">{p.l}</text>
              </g>
            ))}
            <text x="120" y="13" textAnchor="middle" fill={accent} fontSize="10" fontWeight="800" direction="ltr">
              COUPLED CMC TOROID • {device.defaultValue}
            </text>
          </g>
        );

      case 'diode-bridge':
        return (
          <g>
            <rect x="64" y="24" width="112" height="64" rx="5" fill="#181c22" stroke="#475569" strokeWidth="1.8" />
            <text x="120" y="52" textAnchor="middle" fill="#f8fafc" fontSize="13" fontWeight="800" direction="ltr">
              {device.partNumber}
            </text>
            <text x="120" y="68" textAnchor="middle" fill="#94a3b8" fontSize="9" fontWeight="700" direction="ltr">
              DIP-4 • 1A / 1000V
            </text>
            <text x="82" y="80" textAnchor="middle" fill="#ef4444" fontSize="11" fontWeight="800" direction="ltr">+</text>
            <text x="108" y="80" textAnchor="middle" fill={accent} fontSize="11" fontWeight="800" direction="ltr">−</text>
            <text x="134" y="80" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="800" direction="ltr">~</text>
            <text x="158" y="80" textAnchor="middle" fill={pinColor} fontSize="11" fontWeight="800" direction="ltr">~</text>
            {[
              { x: 82, l: '+', c: '#ef4444' },
              { x: 108, l: '−', c: accent },
              { x: 134, l: 'AC1', c: pinColor },
              { x: 158, l: 'AC2', c: pinColor },
            ].map((p) => (
              <g key={p.l}>
                <rect x={p.x - 2.4} y="88" width="4.8" height="22" rx="1" fill="#cbd5e1" />
                <text x={p.x} y="124" textAnchor="middle" fill={p.c} fontSize="9.5" fontWeight="800" direction="ltr">{p.l}</text>
              </g>
            ))}
          </g>
        );

      case 'bjt-to126': {
        const pinLabels = device.pins.length === 3
          ? device.pins.map((p, idx) => `${idx + 1}:${p.shortLabel}`)
          : ['1:E', '2:C', '3:B'];
        return (
          <g>
            <rect x="78" y="16" width="84" height="68" rx="4" fill="#181c22" stroke="#475569" strokeWidth="1.8" />
            <circle cx="120" cy="34" r="8.5" fill="var(--bg-preview, #0a1019)" stroke="#94a3b8" strokeWidth="1.6" />
            <text x="120" y="61" textAnchor="middle" fill="#f1f5f9" fontSize="12" fontWeight="800" direction="ltr">
              {device.partNumber}
            </text>
            <text x="120" y="75" textAnchor="middle" fill="#94a3b8" fontSize="8.5" direction="ltr">
              TO-126 MEDIUM POWER
            </text>
            <rect x="92" y="84" width="5" height="26" rx="1" fill="#cbd5e1" />
            <rect x="117.5" y="84" width="5" height="26" rx="1" fill="#cbd5e1" />
            <rect x="143" y="84" width="5" height="26" rx="1" fill="#cbd5e1" />
            <text x="94.5" y="125" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="800" direction="ltr">{pinLabels[0]}</text>
            <text x="120" y="125" textAnchor="middle" fill={accent} fontSize="10" fontWeight="800" direction="ltr">{pinLabels[1]}</text>
            <text x="145.5" y="125" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="800" direction="ltr">{pinLabels[2]}</text>
          </g>
        );
      }

      case 'custom-blank-box': {
        const pins = device.pins.slice(0, 8);
        const symbolTag = device.defaultValue || 'CUSTOM?';
        return (
          <g>
            <rect
              x="54"
              y="22"
              width="132"
              height="68"
              rx="8"
              fill="rgba(56,189,248,0.09)"
              stroke={accent}
              strokeWidth="2"
              strokeDasharray="6 4"
            />
            <text x="120" y="54" textAnchor="middle" fill={accent} fontSize="20" fontWeight="900" direction="ltr">
              {symbolTag}
            </text>
            <text x="120" y="70" textAnchor="middle" fill={muted} fontSize="8.8" fontWeight="700" direction="ltr">
              CUSTOM BLANK DATASHEET
            </text>
            {pins.map((p, idx) => {
              const step = 124 / Math.max(1, pins.length);
              const px = 58 + step * (idx + 0.5);
              return (
                <g key={p.id}>
                  <rect x={px - 2.2} y="90" width="4.4" height="20" rx="1" fill="#94a3b8" />
                  <text x={px} y="124" textAnchor="middle" fill={pinColor} fontSize="8.5" fontWeight="800" direction="ltr">
                    {p.shortLabel}
                  </text>
                </g>
              );
            })}
          </g>
        );
      }

      case 'resistor-sip9':
        return (
          <g>
            <rect x="24" y="34" width="192" height="44" rx="8" fill="#d99a1e" stroke="#92400e" strokeWidth="2" />
            <circle cx="38" cy="48" r="4" fill="#111827" />
            <text x="124" y="61" textAnchor="middle" fill="#18181b" fontSize="12" fontWeight="900" direction="ltr">103G  8×10kΩ</text>
            {Array.from({ length: 9 }, (_, i) => {
              const px = 36 + i * 21;
              return (
                <g key={i}>
                  <rect x={px - 2} y="78" width="4" height="24" rx="1" fill="#cbd5e1" />
                  <text x={px} y="116" textAnchor="middle" fill={i === 0 ? '#f59e0b' : pinColor} fontSize="7.5" fontWeight="700" direction="ltr">
                    {i === 0 ? 'COM' : `R${i}`}
                  </text>
                </g>
              );
            })}
          </g>
        );

      case 'resistor-rf-50ohm':
        return (
          <g>
            <rect x="64" y="36" width="112" height="52" rx="5" fill="#1b5e42" stroke="#064e3b" strokeWidth="2" />
            <rect x="74" y="46" width="22" height="32" rx="2" fill="#e5b848" />
            <rect x="144" y="46" width="22" height="32" rx="2" fill="#e5b848" />
            <rect x="92" y="48" width="56" height="28" rx="2" fill="#181c24" stroke="#f59e0b" strokeWidth="1.4" />
            <text x="120" y="66" textAnchor="middle" fill="#facc15" fontSize="12" fontWeight="900" direction="ltr">50Ω RF</text>
            <rect x="94" y="88" width="5" height="22" rx="1" fill="#cbd5e1" />
            <rect x="141" y="88" width="5" height="22" rx="1" fill="#cbd5e1" />
            <text x="120" y="126" textAnchor="middle" fill={accent} fontSize="9" fontWeight="700" direction="ltr">PRECISION 50Ω RF LOAD (0.2 nH)</text>
          </g>
        );

      case 'ic-dip20':
        return (
          <g>
            <rect x="26" y="36" width="188" height="60" rx="5" fill="#1e242c" stroke="#475569" strokeWidth="2" />
            <path d="M 26 56 A 9 9 0 0 1 26 76" fill="var(--bg-preview, #0a1019)" stroke="#64748b" strokeWidth="1.4" />
            <circle cx="38" cy="84" r="3" fill={accent} />
            <text x="120" y="69" textAnchor="middle" fill="#e2e8f0" fontSize="11.5" fontWeight="800" direction="ltr">{device.partNumber}</text>
            {Array.from({ length: 10 }, (_, i) => {
              const px = 40 + i * 17.5;
              return (
                <g key={i}>
                  <rect x={px - 2.2} y="22" width="4.4" height="14" rx="1" fill="#cbd5e1" />
                  <rect x={px - 2.2} y="96" width="4.4" height="14" rx="1" fill="#cbd5e1" />
                </g>
              );
            })}
            <text x="120" y="126" textAnchor="middle" fill={accent} fontSize="9" fontWeight="700" direction="ltr">DIP-20 • DUAL 4-BIT TRI-STATE</text>
          </g>
        );

      case 'crystal-hc49s':
        return (
          <g>
            <rect x="52" y="30" width="136" height="50" rx="25" fill="#cbd5e1" stroke="#64748b" strokeWidth="2.4" />
            <rect x="64" y="38" width="112" height="34" rx="17" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1.2" />
            <text x="120" y="60" textAnchor="middle" fill="#1e293b" fontSize="13" fontWeight="900" direction="ltr">16.000 MHz</text>
            <rect x="86" y="80" width="5" height="28" rx="1" fill="#cbd5e1" />
            <rect x="149" y="80" width="5" height="28" rx="1" fill="#cbd5e1" />
            <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">HC-49S QUARTZ RESONATOR (5.08 mm)</text>
          </g>
        );

      case 'to220-power-semi': {
        const p0 = device.pins[0]?.shortLabel ?? '1';
        const p1 = device.pins[1]?.shortLabel ?? '2';
        const p2 = device.pins[2]?.shortLabel ?? '3';
        return (
          <g>
            <rect x="82" y="12" width="76" height="28" rx="3" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.8" />
            <circle cx="120" cy="25" r="7" fill="var(--bg-preview, #0a1019)" stroke="#64748b" strokeWidth="1.5" />
            <rect x="82" y="38" width="76" height="48" rx="3" fill="#1e242f" stroke="#475569" strokeWidth="1.8" />
            <text x="120" y="66" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="800" direction="ltr">{device.partNumber.split('-')[0]}</text>
            {[
              { x: 96, l: p0 },
              { x: 120, l: p1 },
              { x: 144, l: p2 },
            ].map((p) => (
              <g key={p.l}>
                <rect x={p.x - 2.5} y="86" width="5" height="24" rx="1" fill="#cbd5e1" />
                <text x={p.x} y="124" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="800" direction="ltr">{p.l}</text>
              </g>
            ))}
          </g>
        );
      }

      case 'diode-varactor':
        return (
          <g>
            <line x1="28" y1="64" x2="76" y2="64" stroke="#cbd5e1" strokeWidth="4" strokeLinecap="round" />
            <line x1="164" y1="64" x2="212" y2="64" stroke="#cbd5e1" strokeWidth="4" strokeLinecap="round" />
            <rect x="76" y="48" width="88" height="32" rx="10" fill="#2c2458" stroke="#6366f1" strokeWidth="1.8" />
            <rect x="138" y="48" width="14" height="32" fill="#eab308" />
            <text x="108" y="68" textAnchor="middle" fill="#e0e7ff" fontSize="10" fontWeight="800" direction="ltr">BB139</text>
            <text x="48" y="92" textAnchor="middle" fill={pinColor} fontSize="10" fontWeight="700" direction="ltr">A (+)</text>
            <text x="192" y="92" textAnchor="middle" fill="#facc15" fontSize="10" fontWeight="700" direction="ltr">K (Gold)</text>
          </g>
        );

      case 'cap-trimmer-rf':
        return (
          <g>
            <rect x="82" y="24" width="76" height="62" rx="6" fill="#1d64d4" stroke="#1e40af" strokeWidth="2" />
            <circle cx="120" cy="55" r="22" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1.6" />
            <circle cx="120" cy="55" r="15" fill="#d9a438" stroke="#92400e" strokeWidth="1.4" />
            <line x1="108" y1="55" x2="132" y2="55" stroke="#451a03" strokeWidth="3" />
            <line x1="120" y1="43" x2="120" y2="67" stroke="#451a03" strokeWidth="3" />
            <rect x="96" y="86" width="5" height="22" rx="1" fill="#cbd5e1" />
            <rect x="139" y="86" width="5" height="22" rx="1" fill="#cbd5e1" />
            <text x="120" y="124" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="700" direction="ltr">RF TRIMMER CAP • 5–50 pF</text>
          </g>
        );

      case 'pot-trimpot-3296':
        return (
          <g>
            <rect x="76" y="24" width="88" height="68" rx="4" fill="#1a5cc6" stroke="#1e3a8a" strokeWidth="2" />
            <rect x="142" y="14" width="14" height="10" rx="2" fill="#eab308" stroke="#92400e" strokeWidth="1.4" />
            <text x="120" y="62" textAnchor="middle" fill="#f8fafc" fontSize="12" fontWeight="900" direction="ltr">3296W 103</text>
            {[
              { x: 96, l: '1' },
              { x: 120, l: 'W' },
              { x: 144, l: '3' },
            ].map((p) => (
              <g key={p.l}>
                <rect x={p.x - 2} y="92" width="4" height="18" rx="1" fill="#cbd5e1" />
                <text x={p.x} y="124" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="800" direction="ltr">{p.l}</text>
              </g>
            ))}
          </g>
        );

      case 'tl431-to92':
        return (
          <g>
            <path d="M 88 26 L 152 26 L 152 72 Q 120 82 88 72 Z" fill="#1e242c" stroke="#64748b" strokeWidth="2" />
            <text x="120" y="56" textAnchor="middle" fill="#f8fafc" fontSize="12" fontWeight="900" direction="ltr">TL431</text>
            {[
              { x: 96, l: 'REF' },
              { x: 120, l: 'A' },
              { x: 144, l: 'K' },
            ].map((p) => (
              <g key={p.l}>
                <rect x={p.x - 2} y="76" width="4" height="30" rx="1" fill="#cbd5e1" />
                <text x={p.x} y="122" textAnchor="middle" fill={pinColor} fontSize="9.5" fontWeight="800" direction="ltr">{p.l}</text>
              </g>
            ))}
          </g>
        );

      case 'blackbox-dip': {
        const bbxDef = isBlackBoxCatalogId(device.id)
          ? getBlackBoxDefinition(device.id)
          : undefined;
        if (bbxDef && isReal3dPcbBoardBlackBox(bbxDef) && bbxDef.pcbModuleSpec) {
          const spec = bbxDef.pcbModuleSpec;
          const maskColors: Record<string, { fill: string; stroke: string; trace: string }> = {
            green: { fill: '#0e4d23', stroke: '#34d399', trace: '#4ade80' },
            teal: { fill: '#0b515c', stroke: '#2dd4bf', trace: '#5eead4' },
            blue: { fill: '#0e347a', stroke: '#60a5fa', trace: '#93c5fd' },
            black: { fill: '#181e2a', stroke: '#94a3b8', trace: '#64748b' },
            red: { fill: '#7f161e', stroke: '#f87171', trace: '#fca5a5' },
            purple: { fill: '#451a78', stroke: '#c084fc', trace: '#d8b4fe' },
          };
          const pal = maskColors[spec.soldermask] ?? maskColors.green;
          const maxW = 192;
          const maxH = 98;
          const wMm = Math.max(20, spec.widthMm);
          const hMm = Math.max(20, spec.heightMm);
          const scale = Math.min(maxW / wMm, maxH / hMm);
          const bw = Math.max(82, wMm * scale);
          const bh = Math.max(54, hMm * scale);
          const bx = (240 - bw) / 2;
          const by = (116 - bh) / 2 + 2;
          const fps = (spec.footprints ?? []).slice(0, 20);
          return (
            <g>
              {/* Chamfered Real FR-4 PCB Silhouette */}
              <rect
                x={bx}
                y={by}
                width={bw}
                height={bh}
                rx="6"
                fill={pal.fill}
                stroke={pal.stroke}
                strokeWidth="1.6"
              />
              {/* 4 Corner M3 ENIG Gold Mounting Holes */}
              {[
                [bx + 7, by + 7],
                [bx + bw - 7, by + 7],
                [bx + 7, by + bh - 7],
                [bx + bw - 7, by + bh - 7],
              ].map(([hx, hy], idx) => (
                <g key={idx}>
                  <circle cx={hx} cy={hy} r="3.4" fill="#d4af37" />
                  <circle cx={hx} cy={hy} r="1.7" fill="#0a1019" />
                </g>
              ))}
              {/* Mini copper traces preview */}
              {(spec.traces ?? []).slice(0, 28).map((tr, ti) => (
                <line
                  key={ti}
                  x1={bx + tr.x1 * scale}
                  y1={by + tr.y1 * scale}
                  x2={bx + tr.x2 * scale}
                  y2={by + tr.y2 * scale}
                  stroke={tr.layer === 'F.Cu' ? pal.trace : '#38bdf8'}
                  strokeWidth="1"
                  opacity="0.72"
                />
              ))}
              {/* Mounted components silhouettes */}
              {fps.map((fp) => {
                const cx = bx + fp.xMm * scale;
                const cy = by + fp.yMm * scale;
                const rot90 = fp.rotationDeg === 90 || fp.rotationDeg === 270;
                const rw = Math.max(5, (rot90 ? fp.bodyHeightMm : fp.bodyWidthMm) * scale);
                const rh = Math.max(4, (rot90 ? fp.bodyWidthMm : fp.bodyHeightMm) * scale);
                const is7Seg = fp.catalogId.startsWith('display-7seg');
                const isLed = fp.catalogId.startsWith('led-');
                if (is7Seg) {
                  return (
                    <g key={fp.id}>
                      <rect
                        x={cx - rw / 2}
                        y={cy - rh / 2}
                        width={rw}
                        height={rh}
                        rx="1.5"
                        fill="#111827"
                        stroke="#e2e8f0"
                        strokeWidth="0.9"
                      />
                      <text
                        x={cx}
                        y={cy + 3.2}
                        textAnchor="middle"
                        fill="#ff3b30"
                        fontSize={Math.max(7, Math.min(11, rh * 0.72))}
                        fontWeight="900"
                        fontFamily="monospace"
                      >
                        8
                      </text>
                    </g>
                  );
                }
                if (isLed) {
                  return (
                    <circle
                      key={fp.id}
                      cx={cx}
                      cy={cy}
                      r={Math.max(2.6, Math.min(4.5, Math.min(rw, rh) * 0.45))}
                      fill="#ef4444"
                      stroke="#fecaca"
                      strokeWidth="0.7"
                    />
                  );
                }
                return (
                  <rect
                    key={fp.id}
                    x={cx - rw / 2}
                    y={cy - rh / 2}
                    width={rw}
                    height={rh}
                    rx="1.2"
                    fill={fp.pcbConnectorKind ? '#15803d' : '#1e293b'}
                    stroke="#cbd5e1"
                    strokeWidth="0.7"
                  />
                );
              })}
              {/* Bottom label */}
              <text
                x="120"
                y="129"
                textAnchor="middle"
                fill="#e2e8f0"
                fontSize="8.5"
                fontWeight="800"
                direction="ltr"
              >
                {device.partNumber} · {Math.round(wMm)}×{Math.round(hMm)} mm REAL PCB
              </text>
            </g>
          );
        }

        const totalPins = Math.max(8, device.pins.length);
        const nSide = Math.max(4, Math.floor(totalPins / 2));
        const bodyW = Math.min(206, Math.max(116, nSide * 16 + 18));
        const bodyX = (240 - bodyW) / 2;
        const step = bodyW / (nSide + 0.5);
        const startX = bodyX + step * 0.75;
        return (
          <g>
            {/* Obsidian Epoxy Body + Colored Metallic Trim */}
            <rect x={bodyX} y="34" width={bodyW} height="66" rx="5" fill="#141821" stroke="#475569" strokeWidth="1.8" />
            <rect x={bodyX + 1} y="35" width={bodyW - 2} height="4.5" rx="2" fill={accent} />
            <rect x={bodyX + 1} y="94.5" width={bodyW - 2} height="4.5" rx="2" fill={accent} opacity="0.82" />
            {/* Pin-1 left semicircular notch + laser dot + status LED */}
            <path d={`M ${bodyX} 57 A 9 9 0 0 1 ${bodyX} 77`} fill="var(--bg-preview, #0a1019)" stroke="#64748b" strokeWidth="1.4" />
            <circle cx={bodyX + 12} cy="86" r="3" fill={accent} />
            <circle cx={bodyX + bodyW - 11} cy="48" r="3.2" fill="#34d399" />
            <text x="120" y="65" textAnchor="middle" fill="#f8fafc" fontSize="11.5" fontWeight="900" direction="ltr">
              {device.partNumber}
            </text>
            <text x="120" y="79" textAnchor="middle" fill="#94a3b8" fontSize="8" fontWeight="700" direction="ltr">
              {device.packageName} • BLACK BOX
            </text>
            {Array.from({ length: nSide }, (_, i) => {
              const px = startX + i * step;
              const botPin = device.pins[i];
              const topPin = device.pins[nSide * 2 - 1 - i];
              const fs = nSide >= 10 ? 5.6 : 6.6;
              return (
                <g key={i}>
                  <rect x={px - 2.4} y="20" width="4.8" height="14" rx="1" fill="#cbd5e1" />
                  <rect x={px - 2.4} y="100" width="4.8" height="14" rx="1" fill="#cbd5e1" />
                  <text x={px} y="15" textAnchor="middle" fill={accent} fontSize={fs} fontWeight="700" direction="ltr">
                    {(topPin?.shortLabel ?? String(nSide * 2 - i)).slice(0, 4)}
                  </text>
                  <text x={px} y="126" textAnchor="middle" fill={pinColor} fontSize={fs} fontWeight="700" direction="ltr">
                    {(botPin?.shortLabel ?? String(i + 1)).slice(0, 4)}
                  </text>
                </g>
              );
            })}
          </g>
        );
      }

      case 'opto-dip4':
      case 'opto-dip6':
      case 'ic-dip18':
      case 'led-bargraph-10':
      case 'relay-ssr':
      case 'rotary-encoder':
      case 'relay-spdt-5p': {
        const isWhite = device.physicalPreviewId === 'opto-dip6';
        const isBlue = device.physicalPreviewId === 'relay-spdt-5p';
        const isBar = device.physicalPreviewId === 'led-bargraph-10';
        const bodyFill = isWhite ? '#e2e8f0' : isBlue ? '#1d4ed8' : '#181c24';
        const textFill = isWhite ? '#0f172a' : '#f8fafc';
        const pinCount = device.pins.length;
        return (
          <g>
            <rect x="46" y="28" width="148" height="68" rx="6" fill={bodyFill} stroke="#64748b" strokeWidth="1.8" />
            {isBar ? (
              Array.from({ length: 10 }, (_, idx) => (
                <rect
                  key={idx}
                  x={56 + idx * 13}
                  y="40"
                  width="9"
                  height="42"
                  rx="1.5"
                  fill={idx <= 5 ? '#22c55e' : idx <= 7 ? '#eab308' : '#ef4444'}
                  opacity="0.88"
                />
              ))
            ) : (
              <>
                <circle cx="58" cy="84" r="3" fill={accent} />
                <text x="120" y="60" textAnchor="middle" fill={textFill} fontSize="11.5" fontWeight="900" direction="ltr">
                  {device.partNumber}
                </text>
                <text x="120" y="75" textAnchor="middle" fill={isWhite ? '#475569' : '#94a3b8'} fontSize="8" fontWeight="700" direction="ltr">
                  {device.packageName} · {pinCount} PINS
                </text>
              </>
            )}
            {device.pins.slice(0, 10).map((pin, idx) => {
              const step = 136 / Math.max(1, Math.min(10, pinCount));
              const px = 54 + idx * step + step * 0.4;
              return (
                <g key={pin.id}>
                  <rect x={px - 2} y="96" width="4" height="14" rx="1" fill="#cbd5e1" />
                  <text x={px} y="122" textAnchor="middle" fill={pinColor} fontSize="6.4" fontWeight="700" direction="ltr">
                    {pin.shortLabel.slice(0, 4)}
                  </text>
                </g>
              );
            })}
          </g>
        );
      }

      case 'diode-diac':
      case 'switch-reed': {
        const isDiac = device.physicalPreviewId === 'diode-diac';
        return (
          <g>
            <line x1="20" y1="64" x2="72" y2="64" stroke="#cbd5e1" strokeWidth="4" />
            <line x1="168" y1="64" x2="220" y2="64" stroke="#cbd5e1" strokeWidth="4" />
            <rect
              x="72"
              y="48"
              width="96"
              height="32"
              rx="14"
              fill={isDiac ? '#1d4ed8' : 'rgba(186,230,253,0.22)'}
              stroke={isDiac ? '#60a5fa' : '#94a3b8'}
              strokeWidth="2"
            />
            {!isDiac && (
              <>
                <line x1="80" y1="62" x2="128" y2="62" stroke="#eab308" strokeWidth="2.4" />
                <line x1="112" y1="67" x2="160" y2="67" stroke="#eab308" strokeWidth="2.4" />
              </>
            )}
            <text x="120" y="106" textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="800" direction="ltr">
              {device.partNumber} ({device.packageName})
            </text>
          </g>
        );
      }

      case 'antenna-helical':
      case 'antenna-whip':
      case 'antenna-rubber-duck':
      case 'antenna-loopstick':
      case 'antenna-dipole':
      case 'antenna-patch': {
        const isPatch = device.physicalPreviewId === 'antenna-patch';
        const isLoop = device.physicalPreviewId === 'antenna-loopstick';
        const isDipole = device.physicalPreviewId === 'antenna-dipole';
        return (
          <g>
            {isPatch ? (
              <>
                <rect x="74" y="20" width="92" height="72" rx="6" fill="#0e6b3d" stroke="#34d399" strokeWidth="1.6" />
                <rect x="82" y="27" width="76" height="58" rx="4" fill="#f1efe9" stroke="#d4af37" strokeWidth="1.6" />
                <rect x="92" y="36" width="56" height="40" rx="2" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.2" />
                <circle cx="120" cy="56" r="4" fill="#d4af37" />
              </>
            ) : isLoop ? (
              <>
                <rect x="42" y="42" width="156" height="24" rx="11" fill="#334155" stroke="#64748b" strokeWidth="1.8" />
                {Array.from({ length: 12 }, (_, i) => (
                  <rect key={i} x={72 + i * 8} y="38" width="4.5" height="32" rx="2" fill="#d97706" />
                ))}
              </>
            ) : isDipole ? (
              <>
                <line x1="34" y1="48" x2="104" y2="58" stroke="#cbd5e1" strokeWidth="4.5" strokeLinecap="round" />
                <line x1="206" y1="48" x2="136" y2="58" stroke="#cbd5e1" strokeWidth="4.5" strokeLinecap="round" />
                <rect x="100" y="44" width="40" height="34" rx="4" fill="#1e293b" stroke={accent} strokeWidth="1.6" />
                <text x="120" y="65" textAnchor="middle" fill="#f8fafc" fontSize="8.5" fontWeight="900">73Ω</text>
              </>
            ) : (
              <>
                <rect x="108" y="76" width="24" height="16" rx="3" fill="#d4af37" stroke="#facc15" strokeWidth="1.2" />
                <rect
                  x={device.physicalPreviewId === 'antenna-whip' ? 116 : 112}
                  y="14"
                  width={device.physicalPreviewId === 'antenna-whip' ? 8 : 16}
                  height="62"
                  rx="6"
                  fill={device.physicalPreviewId === 'antenna-helical' ? '#d97706' : device.physicalPreviewId === 'antenna-whip' ? '#cbd5e1' : '#1e293b'}
                  stroke={accent}
                  strokeWidth="1.5"
                />
              </>
            )}
            {device.pins.map((p, i) => {
              const span = (device.pins.length - 1) * 28;
              const px = 120 - span / 2 + i * 28;
              return (
                <g key={p.id}>
                  <rect x={px - 2} y="92" width="4" height="16" fill="#cbd5e1" />
                  <text x={px} y="121" textAnchor="middle" fill={pinColor} fontSize="7.5" fontWeight="800" direction="ltr">
                    {p.shortLabel}
                  </text>
                </g>
              );
            })}
            <text x="120" y="133" textAnchor="middle" fill={muted} fontSize="7.5" fontWeight="700" direction="ltr">
              {device.partNumber} · {device.defaultValue}
            </text>
          </g>
        );
      }

      default: {
        // Clean physical package pinout card for all remaining Phase 53 discrete/sensor/module packages
        const nPins = device.pins.length;
        const bodyFill =
          device.physicalPreviewId === 'varistor-mov' || device.physicalPreviewId === 'reg-ldo-ams1117'
            ? '#1d4ed8'
            : device.physicalPreviewId === 'fuse-ptc'
              ? '#ca8a04'
              : device.physicalPreviewId === 'terminal-kf301'
                ? '#15803d'
                : device.physicalPreviewId === 'conn-sma-rf'
                  ? '#b45309'
                  : device.physicalPreviewId === 'peltier-tec'
                    ? '#e2e8f0'
                    : device.physicalPreviewId === 'solar-cell'
                      ? '#1e3a8a'
                      : '#1e293b';
        const txtCol = device.physicalPreviewId === 'peltier-tec' ? '#0f172a' : '#f8fafc';
        return (
          <g>
            <rect x="62" y="22" width="116" height="66" rx="8" fill={bodyFill} stroke="#64748b" strokeWidth="1.8" />
            <text x="120" y="54" textAnchor="middle" fill={txtCol} fontSize="11" fontWeight="900" direction="ltr">
              {device.partNumber}
            </text>
            <text x="120" y="70" textAnchor="middle" fill={device.physicalPreviewId === 'peltier-tec' ? '#475569' : '#cbd5e1'} fontSize="8" fontWeight="700" direction="ltr">
              {device.packageName}
            </text>
            {device.pins.map((p, i) => {
              const span = Math.min(130, (nPins - 1) * 26);
              const px = nPins <= 1 ? 120 : 120 - span / 2 + (i * span) / (nPins - 1);
              return (
                <g key={p.id}>
                  <rect x={px - 2.2} y="88" width="4.4" height="20" rx="1" fill="#cbd5e1" />
                  <text x={px} y="122" textAnchor="middle" fill={pinColor} fontSize="7.4" fontWeight="800" direction="ltr">
                    {p.shortLabel.slice(0, 5)}
                  </text>
                </g>
              );
            })}
          </g>
        );
      }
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
        maxHeight: '155px',
        display: 'block',
        direction: 'ltr',
        unicodeBidi: 'isolate',
      }}
      aria-label={`${device.partNumber} physical pinout`}
    >
      {renderPackage()}
    </svg>
  );
};
