export function BrandLogo({
  size = 28,
  showText = true,
  variant = 'dark',
}: {
  size?: number;
  showText?: boolean;
  variant?: 'dark' | 'light';
}) {
  const isLight = variant === 'light';
  const strokePrimary = isLight ? '#FFFFFF' : '#172B43';
  const strokeAccent = isLight ? '#8AB8E6' : '#2865A6';
  const nodeFill = isLight ? '#8AB8E6' : '#2865A6';
  const textColor = isLight ? 'text-white' : 'text-[#172B43]';
  const subColor = isLight ? 'text-[#A9C2DE]' : 'text-[#2865A6]';

  return (
    <div className="inline-flex items-center gap-2.5 select-none shrink-0">
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="SENTRIX AI logo"
        className="shrink-0"
      >
        <path
          d="M18 3L5.5 7.8V17.4C5.5 25.1 10.9 31.6 18 33.8C25.1 31.6 30.5 25.1 30.5 17.4V7.8L18 3Z"
          stroke={strokePrimary}
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path
          d="M18 10.5L12.5 15.8M18 10.5L23.5 15.8M12.5 15.8L18 24.5M23.5 15.8L18 24.5M12.5 15.8H23.5"
          stroke={strokeAccent}
          strokeWidth="1.35"
          strokeLinecap="round"
        />
        <circle cx="18" cy="10.5" r="2.1" fill={nodeFill} />
        <circle cx="12.5" cy="15.8" r="1.9" fill={strokePrimary} />
        <circle cx="23.5" cy="15.8" r="1.9" fill={strokePrimary} />
        <circle cx="18" cy="24.5" r="2.1" fill={nodeFill} />
      </svg>
      {showText && (
        <span className={`font-sans text-[15px] font-semibold tracking-tight whitespace-nowrap shrink-0 ${textColor}`}>
          SENTRIX <span className={subColor}>AI</span>
        </span>
      )}
    </div>
  );
}
