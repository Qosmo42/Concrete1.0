export default function SaarthiLogo({
  size = 'md',
  showText = true,
  iconOnly = false,
  className = '',
}) {
  const displayText = showText && !iconOnly;
  const containerSize =
    size === 'xs'
      ? 'h-6 w-6 rounded-md'
      : size === 'sm'
      ? 'h-8 w-8 rounded-lg'
      : size === 'lg'
      ? 'h-11 w-11 rounded-xl'
      : 'h-9 w-9 rounded-xl';
  const svgSize = size === 'xs' ? 15 : size === 'sm' ? 20 : size === 'lg' ? 28 : 23;
  const wordmarkSize =
    size === 'xs'
      ? 'text-[14px]'
      : size === 'lg'
      ? 'text-[20px]'
      : size === 'sm'
      ? 'text-[15.5px]'
      : 'text-[17px]';

  // Evenly spaced upper Rath Chakra spokes (every 30 deg, 12-spoke chariot wheel geometry)
  // Center (16, 18.6), spanning inner clearance r=2.7 to rim r=8.2
  const spokes = [
    [13.3, 18.6, 7.8, 18.6],       // 180 deg
    [13.66, 17.25, 8.9, 14.5],     // 150 deg
    [14.65, 16.26, 11.9, 11.5],    // 120 deg
    [16, 15.9, 16, 10.4],          // 90 deg
    [17.35, 16.26, 20.1, 11.5],    // 60 deg
    [18.34, 17.25, 23.1, 14.5],    // 30 deg
    [18.7, 18.6, 24.2, 18.6],      // 0 deg
  ];

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <div
        className={`relative flex shrink-0 items-center justify-center ${containerSize} border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-colors`}
      >
        <svg
          width={svgSize}
          height={svgSize}
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* Guiding 4-point star spark above the chakra */}
          <path
            d="M16 1.2L16.95 3.65L19.4 4.6L16.95 5.55L16 8L15.05 5.55L12.6 4.6L15.05 3.65L16 1.2Z"
            fill="var(--accent)"
          />

          {/* Rath Chakra outer rim rising behind the open book */}
          <path
            d="M7.65 20.9A8.65 8.65 0 1 1 24.35 20.9"
            stroke="var(--text-primary)"
            strokeWidth="1.7"
            strokeLinecap="round"
          />

          {/* Rath Chakra evenly spaced spokes */}
          {spokes.map(([x1, y1, x2, y2], idx) => (
            <line
              key={idx}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="var(--text-primary)"
              strokeWidth="1.15"
              strokeLinecap="round"
            />
          ))}

          {/* Warm terracotta circular hub */}
          <circle cx="16" cy="18.6" r="2.15" fill="var(--accent)" />

          {/* Open academic book in the foreground (masked against wheel behind it) */}
          <path
            d="M16 22.8C13.2 20.6 9 20.1 4.6 21.1V27.6C9 26.6 13.2 27.1 16 29.3C18.8 27.1 23 26.6 27.4 27.6V21.1C23 20.1 18.8 20.6 16 22.8Z"
            fill="var(--bg-card)"
            stroke="var(--text-primary)"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <line
            x1="16"
            y1="22.8"
            x2="16"
            y2="29.3"
            stroke="var(--text-primary)"
            strokeWidth="1.45"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {displayText && (
        <div className="flex flex-col leading-none">
          <span
            className={`font-serif font-semibold tracking-tight text-[var(--text-primary)] ${wordmarkSize}`}
          >
            PEC-SAARTHI
          </span>
          <span className="mt-0.5 text-[9.5px] font-medium uppercase tracking-[0.18em] text-[var(--accent)]">
            AI Study Assistant
          </span>
        </div>
      )}
    </div>
  );
}
