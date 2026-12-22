export function LogoMark({ size = 38 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect width="40" height="40" rx="13" fill="#B98ABB" />
      <path d="M11 13.5C14.5 8.5 25.5 8 29 14.5C32.5 21 27.5 30.5 19.5 31C11.5 31.5 7 24.5 11 13.5Z" stroke="white" strokeWidth="1.8" />
      <path d="M13 11.5C19 14 25 19.5 27 28M10.5 18C17 17 25 18.5 29.5 23M12 27C16 22.5 22.5 14 25.5 11M17.5 31C18.5 24 24 16.5 29 15" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M29.5 8.5L32.5 33" stroke="#F5D7E7" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M32.5 33C32.5 35.5 29.5 35.5 29.5 33.5" stroke="#F5D7E7" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand ${compact ? 'brand-compact' : ''}`}>
      <LogoMark size={compact ? 34 : 40} />
      {!compact && (
        <div>
          <strong>maelia</strong>
          <span>Studio de crochet</span>
        </div>
      )}
    </div>
  );
}
