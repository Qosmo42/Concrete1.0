/**
 * CircuitLoft — Bespoke Geometric C·L PCB Trace Brand Mark
 *
 * Pure vector SVG monogram combining a 45° chamfered PCB "C" trace,
 * interlocking architectural "L" loft trace, and dual copper via pads.
 * Adapts automatically to Dark/Light surfaces and any custom Accent color.
 */

import React from 'react';

export interface CircuitLoftLogoProps {
  size?: number;
  className?: string;
}

export const CircuitLoftLogo: React.FC<CircuitLoftLogoProps> = React.memo(
  ({ size = 22, className }) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="1.25"
        y="1.25"
        width="29.5"
        height="29.5"
        rx="3"
        fill="var(--bg-input)"
        stroke="var(--border-strong)"
        strokeWidth="1.25"
      />
      <path
        d="M23.5 8.5 H12 L8.5 12 V20 L12 23.5 H19.5"
        stroke="var(--text-primary)"
        strokeWidth="2.5"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M15.5 12.5 V19 H23.5"
        stroke="var(--accent)"
        strokeWidth="2.5"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <circle
        cx="23.5"
        cy="8.5"
        r="2.15"
        fill="var(--bg-input)"
        stroke="var(--text-primary)"
        strokeWidth="1.75"
      />
      <circle cx="23.5" cy="19" r="2.25" fill="var(--accent)" />
    </svg>
  )
);
