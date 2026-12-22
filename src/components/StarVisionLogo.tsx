interface StarVisionLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  customLogoUrl?: string;
}

export function StarVisionLogo({ size = 'md', className = '' }: StarVisionLogoProps) {
  const sizeStyles = {
    sm: { text: 'text-[15px]', heart: 16 },
    md: { text: 'text-[18px]', heart: 19 },
    lg: { text: 'text-[30px] sm:text-[38px]', heart: 32 },
  }[size];

  const clipId = `sv-heart-${size}`;

  return (
    <span
      className={`inline-flex items-center font-display font-extrabold text-[var(--ink)] leading-none tracking-[0.04em] select-none whitespace-nowrap shrink-0 ${sizeStyles.text} ${className}`}
      aria-label="STARVISION"
    >
      <span>STAR</span>
      <svg
        width={sizeStyles.heart}
        height={sizeStyles.heart}
        viewBox="0 0 64 64"
        className="inline-block -mx-[1px] shrink-0"
        role="img"
        aria-label="V"
      >
        <defs>
          <clipPath id={clipId}>
            <path d="M32 58C32 58 6 41.2 6 22.8C6 14 12.6 8 20.6 8C25.6 8 29.9 10.6 32 14.8C34.1 10.6 38.4 8 43.4 8C51.4 8 58 14 58 22.8C58 41.2 32 58 32 58Z" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="64" height="64" fill="var(--accent)" />
          <circle cx="27" cy="31" r="12.5" fill="var(--accent-ink)" />
          <circle cx="30.6" cy="31" r="10" fill="var(--accent)" />
          <polygon
            points="43.5,24.8 45.2,29.5 50.2,29.5 46.2,32.5 47.7,37.3 43.5,34.4 39.3,37.3 40.8,32.5 36.8,29.5 41.8,29.5"
            fill="var(--accent-ink)"
            transform="rotate(-14 43.5 31)"
          />
        </g>
      </svg>
      <span>ISION</span>
    </span>
  );
}
