import React from "react";

interface BrandLogoProps {
  variant?: "light" | "dark";
  className?: string;
}

/**
 * Crisp vector rendition of the Tech Tears Ltd. mark.
 * - Light variant: Deep Midnight Navy lettering + Signal Red circuit E & bar (no grey).
 * - Dark variant: Pure Glacial White lettering + Signal Red circuit E & bar (no grey box).
 */
export function BrandLogo({ variant = "light", className = "h-10 w-auto" }: BrandLogoProps) {
  const inkColor = variant === "dark" ? "#FFFFFF" : "#081529";
  const accentRed = variant === "dark" ? "#F42537" : "#E11D2E";

  return (
    <svg
      viewBox="0 0 360 162"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Tech Tears Ltd."
      role="img"
    >
      {/* Letter T */}
      <path
        d="M8 14H88V31H57V102H38V31H8V14Z"
        fill={inkColor}
      />

      {/* Circuit E — Top Node (left bar + right ring) */}
      <rect x="103" y="13" width="38" height="17" rx="1.5" fill={accentRed} />
      <circle cx="151" cy="21.5" r="14.5" stroke={accentRed} strokeWidth="9" />

      {/* Circuit E — Middle Node (left ring + right bar) */}
      <circle cx="99" cy="57.5" r="14.5" stroke={accentRed} strokeWidth="9" />
      <rect x="109" y="49" width="38" height="17" rx="1.5" fill={accentRed} />

      {/* Circuit E — Bottom Node (left bar + right ring) */}
      <rect x="103" y="85" width="38" height="17" rx="1.5" fill={accentRed} />
      <circle cx="151" cy="93.5" r="14.5" stroke={accentRed} strokeWidth="9" />

      {/* Letter C */}
      <path
        d="M254.5 80.5C247.5 94 234 103.5 216.5 103.5C190.5 103.5 171 84.2 171 58C171 31.8 190.5 12.5 216.5 12.5C233.8 12.5 247.2 21.8 254.2 35L237.8 43.2C233.6 34.8 226 29.2 216.2 29.2C200.5 29.2 190.2 41.2 190.2 58C190.2 74.8 200.5 86.8 216.2 86.8C226.2 86.8 233.8 81 238 72.5L254.5 80.5Z"
        fill={inkColor}
      />

      {/* Letter H */}
      <path
        d="M273 14H292V49H333V14H352V102H333V65.5H292V102H273V14Z"
        fill={inkColor}
      />

      {/* Sub-wordmark: tears ltd. */}
      <text
        x="38"
        y="150"
        fill={inkColor}
        fontFamily="system-ui, -apple-system, 'Segoe UI', sans-serif"
        fontSize="38"
        fontWeight="400"
        letterSpacing="1.2"
      >
        tears ltd.
      </text>

      {/* Bottom Right Signal Red Bar */}
      <rect x="234" y="140" width="118" height="11" rx="1" fill={accentRed} />
    </svg>
  );
}
