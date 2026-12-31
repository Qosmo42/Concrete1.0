/**
 * CircuitLoft — High-Craft Miniature Hardware SVG Icons for All 7 Bench Instruments
 *
 * Crisp 36×24 technical front-panel illustrations so each bench instrument in the
 * Instruments Ribbon Tab is unmistakably recognizable at a single glance.
 */

import React from 'react';

/** 1. RIGOL DS1054Z — 4CH Digital Oscilloscope (dual yellow/cyan sine screen + knobs + 4 BNC) */
export const InstIconRigolScope: React.FC = () => (
  <svg width="36" height="24" viewBox="0 0 36 24" fill="none" aria-hidden="true">
    <rect x="1.5" y="2" width="33" height="20" rx="3" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
    <rect x="4" y="4.5" width="18" height="12.5" rx="1.5" fill="#07111e" stroke="#38bdf8" strokeWidth="0.9" />
    {/* Grid */}
    <line x1="10" y1="4.8" x2="10" y2="16.7" stroke="#1e3a5f" strokeWidth="0.6" />
    <line x1="16" y1="4.8" x2="16" y2="16.7" stroke="#1e3a5f" strokeWidth="0.6" />
    <line x1="4.3" y1="10.8" x2="21.7" y2="10.8" stroke="#1e3a5f" strokeWidth="0.6" />
    {/* Yellow CH1 & Cyan CH2 waves */}
    <path d="M4.8 10.8 Q7 5.8 9.2 10.8 T13.6 10.8 T18 10.8 T21.2 10.8" stroke="#facc15" strokeWidth="1.35" strokeLinecap="round" />
    <path d="M4.8 12.2 Q7.5 15.6 10.2 12.2 T15.6 12.2 T21.2 12.2" stroke="#22d3ee" strokeWidth="1.1" strokeLinecap="round" opacity="0.9" />
    {/* Knobs on right */}
    <circle cx="26.5" cy="7.5" r="2.1" fill="#475569" stroke="#cbd5e1" strokeWidth="0.8" />
    <circle cx="31" cy="7.5" r="1.5" fill="#475569" stroke="#94a3b8" strokeWidth="0.7" />
    <circle cx="26.5" cy="13" r="1.6" fill="#475569" stroke="#94a3b8" strokeWidth="0.7" />
    <circle cx="31" cy="13" r="1.6" fill="#475569" stroke="#94a3b8" strokeWidth="0.7" />
    {/* 4 BNC ports bottom */}
    <circle cx="8" cy="19.4" r="1.2" fill="#facc15" />
    <circle cx="13" cy="19.4" r="1.2" fill="#22d3ee" />
    <circle cx="18" cy="19.4" r="1.2" fill="#c084fc" />
    <circle cx="23" cy="19.4" r="1.2" fill="#60a5fa" />
  </svg>
);

/** 2. MATRIX MPS-3005H-3 — Triple DC Bench Power Supply (twin LED meters + red/black posts) */
export const InstIconMatrixPsu: React.FC = () => (
  <svg width="36" height="24" viewBox="0 0 36 24" fill="none" aria-hidden="true">
    <rect x="2" y="2" width="32" height="20" rx="3" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
    {/* Dual digital LED readout windows */}
    <rect x="4.5" y="4.5" width="12.5" height="6.2" rx="1.2" fill="#090f18" stroke="#334155" strokeWidth="0.8" />
    <rect x="19" y="4.5" width="12.5" height="6.2" rx="1.2" fill="#090f18" stroke="#334155" strokeWidth="0.8" />
    {/* Glowing green/red 7-seg bars */}
    <line x1="6.4" y1="7.6" x2="11" y2="7.6" stroke="#34d399" strokeWidth="1.7" strokeLinecap="round" />
    <line x1="12.8" y1="7.6" x2="15.3" y2="7.6" stroke="#f87171" strokeWidth="1.5" strokeLinecap="round" />
    <line x1="20.9" y1="7.6" x2="25.5" y2="7.6" stroke="#34d399" strokeWidth="1.7" strokeLinecap="round" />
    <line x1="27.3" y1="7.6" x2="29.8" y2="7.6" stroke="#f87171" strokeWidth="1.5" strokeLinecap="round" />
    {/* V/I knobs */}
    <circle cx="9" cy="14" r="1.7" fill="#475569" stroke="#cbd5e1" strokeWidth="0.8" />
    <circle cx="14.5" cy="14" r="1.4" fill="#475569" stroke="#94a3b8" strokeWidth="0.7" />
    <circle cx="21.5" cy="14" r="1.7" fill="#475569" stroke="#cbd5e1" strokeWidth="0.8" />
    <circle cx="27" cy="14" r="1.4" fill="#475569" stroke="#94a3b8" strokeWidth="0.7" />
    {/* Red/Black binding posts */}
    <circle cx="7.5" cy="19.1" r="1.55" fill="#111827" stroke="#94a3b8" strokeWidth="0.8" />
    <circle cx="12.5" cy="19.1" r="1.55" fill="#ef4444" stroke="#fca5a5" strokeWidth="0.6" />
    <circle cx="23.5" cy="19.1" r="1.55" fill="#111827" stroke="#94a3b8" strokeWidth="0.8" />
    <circle cx="28.5" cy="19.1" r="1.55" fill="#ef4444" stroke="#fca5a5" strokeWidth="0.6" />
  </svg>
);

/** 3. APS-500X — Programmable AC Power Source (sine OLED + red/blue/green AC output posts) */
export const InstIconApsAc: React.FC = () => (
  <svg width="36" height="24" viewBox="0 0 36 24" fill="none" aria-hidden="true">
    <rect x="2" y="2" width="32" height="20" rx="3" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
    <rect x="4.5" y="4.5" width="17" height="11" rx="1.5" fill="#061221" stroke="#38bdf8" strokeWidth="0.9" />
    {/* AC Sine trace */}
    <path d="M6 10.4 C7.8 6.2, 10.2 6.2, 12 10.4 C13.8 14.6, 16.2 14.6, 18 10.4 C19 8.1, 20 8.1, 20.5 10.4" stroke="#fbbf24" strokeWidth="1.5" strokeLinecap="round" />
    {/* Right knobs */}
    <circle cx="26" cy="7.8" r="2.2" fill="#334155" stroke="#38bdf8" strokeWidth="0.9" />
    <circle cx="30.5" cy="12.8" r="1.6" fill="#475569" stroke="#cbd5e1" strokeWidth="0.7" />
    {/* Red L / Blue N / Green PE terminals */}
    <circle cx="9.5" cy="19" r="1.65" fill="#ef4444" stroke="#fca5a5" strokeWidth="0.6" />
    <circle cx="15" cy="19" r="1.65" fill="#3b82f6" stroke="#93c5fd" strokeWidth="0.6" />
    <circle cx="20.5" cy="19" r="1.65" fill="#22c55e" stroke="#86efac" strokeWidth="0.6" />
    {/* Outlet slot */}
    <rect x="25.5" y="16.8" width="6" height="3.6" rx="0.9" fill="#0f172a" stroke="#64748b" strokeWidth="0.7" />
  </svg>
);

/** 4. ROLLS MU118 — Handheld True-RMS Digital Multimeter (yellow/red holster + LCD + rotary dial) */
export const InstIconRollsDmm: React.FC = () => (
  <svg width="26" height="24" viewBox="0 0 26 24" fill="none" aria-hidden="true">
    {/* Holster body */}
    <rect x="5" y="1.5" width="16" height="21" rx="3.2" fill="#b91c1c" stroke="#f87171" strokeWidth="1" />
    <rect x="6.8" y="3" width="12.4" height="18" rx="2" fill="#1e293b" />
    {/* LCD display */}
    <rect x="8.2" y="4.3" width="9.6" height="4.8" rx="0.9" fill="#a7f3d0" stroke="#059669" strokeWidth="0.6" />
    <line x1="9.6" y1="6.7" x2="16.2" y2="6.7" stroke="#064e3b" strokeWidth="1.5" strokeLinecap="round" />
    {/* Central Rotary Selector Dial */}
    <circle cx="13" cy="13.7" r="3.4" fill="#334155" stroke="#facc15" strokeWidth="1" />
    <line x1="13" y1="10.7" x2="14.7" y2="15.8" stroke="#facc15" strokeWidth="1.4" strokeLinecap="round" />
    {/* Probe jacks */}
    <circle cx="9.8" cy="19.1" r="1.15" fill="#111827" stroke="#94a3b8" strokeWidth="0.6" />
    <circle cx="13" cy="19.1" r="1.15" fill="#ef4444" />
    <circle cx="16.2" cy="19.1" r="1.15" fill="#ef4444" />
  </svg>
);

/** 5. RIGOL DG1022Z — Dual-Channel 25 MHz DDS Function Generator (split CH1/CH2 LCD + 2 BNC) */
export const InstIconRigolDg1022z: React.FC = () => (
  <svg width="36" height="24" viewBox="0 0 36 24" fill="none" aria-hidden="true">
    <rect x="1.5" y="2.5" width="33" height="19" rx="3" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.2" />
    {/* Split dual-channel DDS screen */}
    <rect x="4" y="5" width="16.5" height="12" rx="1.4" fill="#06101c" stroke="#38bdf8" strokeWidth="0.85" />
    <line x1="12.2" y1="5.2" x2="12.2" y2="16.8" stroke="#1e3a5f" strokeWidth="0.8" />
    {/* CH1 Yellow Sine */}
    <path d="M5 10.6 Q6.8 6.8 8.6 10.6 T11.4 10.6" stroke="#facc15" strokeWidth="1.4" strokeLinecap="round" />
    {/* CH2 Cyan Square */}
    <path d="M13.2 12.6 L13.2 8.8 L16 8.8 L16 12.6 L18.8 12.6 L18.8 8.8" stroke="#22d3ee" strokeWidth="1.3" strokeLinejoin="round" />
    {/* Keypad + silver encoder */}
    <rect x="22.2" y="5.5" width="4.5" height="6.2" rx="0.8" fill="#334155" stroke="#64748b" strokeWidth="0.6" />
    <circle cx="30.5" cy="8.5" r="2.3" fill="#64748b" stroke="#e2e8f0" strokeWidth="0.9" />
    {/* Twin 50Ω BNC outputs */}
    <circle cx="24.2" cy="17.2" r="2" fill="#0f172a" stroke="#facc15" strokeWidth="1.2" />
    <circle cx="24.2" cy="17.2" r="0.6" fill="#facc15" />
    <circle cx="30.2" cy="17.2" r="2" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.2" />
    <circle cx="30.2" cy="17.2" r="0.6" fill="#22d3ee" />
  </svg>
);

/** 6. RIGOL DSA815-TG — 1.5 GHz RF Spectrum Analyzer (FFT Peak + Waterfall + Air-Sense Whip) */
export const InstIconRigolDsa815: React.FC = () => (
  <svg width="36" height="24" viewBox="0 0 36 24" fill="none" aria-hidden="true">
    {/* Rear Air-Sense whip antenna */}
    <line x1="27.5" y1="0.8" x2="27.5" y2="4.2" stroke="#cbd5e1" strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="27.5" cy="0.9" r="0.9" fill="#38bdf8" />
    {/* Chassis with rugged bumpers */}
    <rect x="1.5" y="4" width="33" height="18.5" rx="3" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
    {/* Large Spectrum + Waterfall Screen */}
    <rect x="4" y="6.2" width="18.5" height="14" rx="1.4" fill="#050b14" stroke="#38bdf8" strokeWidth="0.9" />
    {/* Gold FFT spectrum peak */}
    <path d="M5 14 L8.5 13.7 L11.2 13.2 L13.2 7.8 L15.2 13.2 L18 13.8 L21.4 13.9" stroke="#facc15" strokeWidth="1.35" strokeLinejoin="round" />
    <polygon points="13.2,6.7 14.3,7.9 13.2,9.1 12.1,7.9" fill="#38bdf8" />
    {/* Bottom Waterfall heat strip */}
    <rect x="4.6" y="15.8" width="17.3" height="3.8" rx="0.6" fill="#0c2d57" />
    <rect x="11.4" y="15.8" width="3.6" height="3.8" fill="#f59e0b" opacity="0.85" />
    <rect x="12.5" y="15.8" width="1.4" height="3.8" fill="#fde047" />
    {/* Right dial + RF IN / TG N-connectors */}
    <circle cx="28.8" cy="9.6" r="2.3" fill="#64748b" stroke="#e2e8f0" strokeWidth="0.9" />
    <circle cx="25.8" cy="18.2" r="1.8" fill="#0f172a" stroke="#a855f7" strokeWidth="1.15" />
    <circle cx="31.2" cy="18.2" r="1.8" fill="#0f172a" stroke="#06b6d4" strokeWidth="1.15" />
  </svg>
);

/** 7. 3-Axis Handheld RF Field Meter (iconic spherical isotropic dome + glowing E/H/S OLED) */
export const InstIconRfFieldMeter: React.FC = () => (
  <svg width="26" height="24" viewBox="0 0 26 24" fill="none" aria-hidden="true">
    {/* Iconic top 3-axis isotropic probe sphere + mini whip */}
    <circle cx="10.2" cy="4.4" r="3.1" fill="#cbd5e1" stroke="#38bdf8" strokeWidth="1" />
    <circle cx="9.3" cy="3.5" r="1" fill="#ffffff" opacity="0.75" />
    <line x1="16.4" y1="1.6" x2="16.4" y2="7.4" stroke="#94a3b8" strokeWidth="1.3" strokeLinecap="round" />
    {/* Handheld metallic body */}
    <rect x="5.8" y="7.2" width="14.4" height="15.6" rx="2.8" fill="#334155" stroke="#94a3b8" strokeWidth="1.1" />
    {/* Glowing E/H/S OLED display */}
    <rect x="7.8" y="9" width="10.4" height="9.2" rx="1.2" fill="#071324" stroke="#38bdf8" strokeWidth="0.8" />
    <line x1="9.2" y1="11.2" x2="16.6" y2="11.2" stroke="#38bdf8" strokeWidth="1.3" strokeLinecap="round" />
    <line x1="9.2" y1="13.5" x2="15.4" y2="13.5" stroke="#c084fc" strokeWidth="1.3" strokeLinecap="round" />
    {/* Mini green->yellow->red bargraph */}
    <line x1="9.2" y1="16.3" x2="12.6" y2="16.3" stroke="#22c55e" strokeWidth="1.5" strokeLinecap="round" />
    <line x1="13.4" y1="16.3" x2="15.1" y2="16.3" stroke="#eab308" strokeWidth="1.5" strokeLinecap="round" />
    <line x1="15.8" y1="16.3" x2="16.8" y2="16.3" stroke="#ef4444" strokeWidth="1.5" strokeLinecap="round" />
    {/* Bottom key strip */}
    <circle cx="9.4" cy="20.4" r="0.85" fill="#94a3b8" />
    <circle cx="13" cy="20.4" r="0.85" fill="#38bdf8" />
    <circle cx="16.6" cy="20.4" r="0.85" fill="#ef4444" />
  </svg>
);
