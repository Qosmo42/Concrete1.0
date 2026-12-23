interface SwooshDividerProps {
  className?: string;
  flip?: boolean;
}

/**
 * Single restrained cyan double-swoosh divider echoing the curve in Anisa's official logo.
 */
export function SwooshDivider({ className = '', flip = false }: SwooshDividerProps) {
  return (
    <div className={`w-full overflow-hidden leading-none select-none ${className}`} aria-hidden="true">
      <svg
        viewBox="0 0 1440 56"
        preserveAspectRatio="none"
        className={`block w-full h-8 sm:h-11 ${flip ? 'scale-x-[-1]' : ''}`}
      >
        <path
          d="M0 36 C 320 6, 680 54, 1080 22 C 1240 10, 1360 16, 1440 24"
          fill="none"
          stroke="#009EE0"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M0 44 C 350 18, 720 60, 1110 30 C 1260 18, 1370 24, 1440 31"
          fill="none"
          stroke="#009EE0"
          strokeOpacity="0.45"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
