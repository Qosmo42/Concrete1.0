interface LogoMarkProps {
  className?: string;
}

/**
 * Crisp geometric vector emblem matching the official InAmigos Foundation
 * 5-figure star mark ("IAF") for small navigation lockups, paired with the
 * official /logo/mark.png and /logo/mark-dark.png files in full identity sections.
 */
export function LogoMark({ className = 'w-9 h-9' }: LogoMarkProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Top-Left Orange Figure */}
      <path d="M49 7 L34 36 L14 38 L46 43 Z" fill="#E85325" />
      <circle cx="32" cy="24" r="7.5" fill="#E85325" />
      {/* Top-Right Blue Figure */}
      <path d="M51 7 L66 36 L86 38 L54 43 Z" fill="#1F88C9" />
      <circle cx="68" cy="24" r="7.5" fill="#1F88C9" />
      {/* Bottom-Right Magenta Figure */}
      <path d="M88 41 L64 60 L75 84 L55 56 Z" fill="#971E6F" />
      <circle cx="77" cy="60" r="7.5" fill="#971E6F" />
      {/* Bottom-Center Green Figure */}
      <path d="M71 88 L50 69 L29 88 L50 60 Z" fill="#129A3E" />
      <circle cx="50" cy="83" r="7.5" fill="#129A3E" />
      {/* Bottom-Left Amber Figure */}
      <path d="M12 41 L36 60 L25 84 L45 56 Z" fill="#EFA81E" />
      <circle cx="23" cy="60" r="7.5" fill="#EFA81E" />
      {/* Center IAF Core */}
      <circle cx="50" cy="50" r="14" fill="#F8F6EF" />
      <text
        x="50"
        y="54.5"
        textAnchor="middle"
        fill="#1C1917"
        fontSize="12.5"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, sans-serif"
        letterSpacing="0.02em"
      >
        IAF
      </text>
    </svg>
  );
}
