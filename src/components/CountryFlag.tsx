interface CountryFlagProps {
  code: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = {
  sm: 'w-6 h-4',
  md: 'w-9 h-6',
  lg: 'w-12 h-8',
};

/**
 * Crisp inline SVG national flags so countries render identically across all OS/browser environments.
 */
export function CountryFlag({ code, size = 'md', className = '' }: CountryFlagProps) {
  const iso = (code || '').toUpperCase().trim();
  const dim = SIZES[size];

  const renderSvg = () => {
    switch (iso) {
      case 'TR':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="24" fill="#E30A17" />
            <circle cx="14.5" cy="12" r="6" fill="#FFFFFF" />
            <circle cx="16" cy="12" r="4.8" fill="#E30A17" />
            <polygon
              points="22.8,8.8 23.7,11.1 26.2,11.1 24.2,12.6 24.9,14.9 22.8,13.5 20.7,14.9 21.4,12.6 19.4,11.1 21.9,11.1"
              fill="#FFFFFF"
              transform="rotate(-12 22.8 12)"
            />
          </svg>
        );
      case 'UA':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="12" fill="#005BBB" />
            <rect y="12" width="36" height="12" fill="#FFD500" />
          </svg>
        );
      case 'SE':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="24" fill="#006AA7" />
            <rect x="10" width="4.5" height="24" fill="#FECC00" />
            <rect y="9.75" width="36" height="4.5" fill="#FECC00" />
          </svg>
        );
      case 'IT':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="12" height="24" fill="#008C45" />
            <rect x="12" width="12" height="24" fill="#F4F5F0" />
            <rect x="24" width="12" height="24" fill="#CD212A" />
          </svg>
        );
      case 'NO':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="24" fill="#BA0C2F" />
            <rect x="9" width="6" height="24" fill="#FFFFFF" />
            <rect y="9" width="36" height="6" fill="#FFFFFF" />
            <rect x="10.5" width="3" height="24" fill="#00205B" />
            <rect y="10.5" width="36" height="3" fill="#00205B" />
          </svg>
        );
      case 'FR':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="12" height="24" fill="#002395" />
            <rect x="12" width="12" height="24" fill="#FFFFFF" />
            <rect x="24" width="12" height="24" fill="#ED2939" />
          </svg>
        );
      case 'FI':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="24" fill="#FFFFFF" />
            <rect x="9.5" width="5.5" height="24" fill="#003580" />
            <rect y="9.25" width="36" height="5.5" fill="#003580" />
          </svg>
        );
      case 'ES':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="6" fill="#AA151B" />
            <rect y="6" width="36" height="12" fill="#F1BF00" />
            <rect y="18" width="36" height="6" fill="#AA151B" />
            <rect x="8.5" y="9" width="3.5" height="6" rx="1" fill="#AA151B" />
          </svg>
        );
      case 'PL':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="12" fill="#FFFFFF" />
            <rect y="12" width="36" height="12" fill="#DC143C" />
          </svg>
        );
      case 'GR':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="24" fill="#0D5EAF" />
            <rect y="2.66" width="36" height="2.66" fill="#FFFFFF" />
            <rect y="8" width="36" height="2.66" fill="#FFFFFF" />
            <rect y="13.33" width="36" height="2.66" fill="#FFFFFF" />
            <rect y="18.66" width="36" height="2.66" fill="#FFFFFF" />
            <rect width="13.3" height="13.3" fill="#0D5EAF" />
            <rect x="5.3" width="2.7" height="13.3" fill="#FFFFFF" />
            <rect y="5.3" width="13.3" height="2.7" fill="#FFFFFF" />
          </svg>
        );
      case 'GB':
      case 'UK':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="24" fill="#012169" />
            <path d="M0,0 L36,24 M36,0 L0,24" stroke="#FFFFFF" strokeWidth="4.2" />
            <path d="M0,0 L36,24 M36,0 L0,24" stroke="#C8102E" strokeWidth="2.2" />
            <rect x="14.5" width="7" height="24" fill="#FFFFFF" />
            <rect y="8.5" width="36" height="7" fill="#FFFFFF" />
            <rect x="15.8" width="4.4" height="24" fill="#C8102E" />
            <rect y="9.8" width="36" height="4.4" fill="#C8102E" />
          </svg>
        );
      case 'AT':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="8" fill="#ED2939" />
            <rect y="8" width="36" height="8" fill="#FFFFFF" />
            <rect y="16" width="36" height="8" fill="#ED2939" />
          </svg>
        );
      case 'CH':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="24" fill="#D52B1E" />
            <rect x="15.5" y="4.5" width="5" height="15" fill="#FFFFFF" />
            <rect x="10.5" y="9.5" width="15" height="5" fill="#FFFFFF" />
          </svg>
        );
      case 'HR':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="8" fill="#FF0000" />
            <rect y="8" width="36" height="8" fill="#FFFFFF" />
            <rect y="16" width="36" height="8" fill="#171796" />
            <rect x="14.5" y="7.5" width="7" height="9" rx="1" fill="#FFFFFF" stroke="#FF0000" strokeWidth="0.8" />
            <rect x="15" y="8" width="2" height="2" fill="#FF0000" />
            <rect x="19" y="8" width="2" height="2" fill="#FF0000" />
            <rect x="17" y="10" width="2" height="2" fill="#FF0000" />
            <rect x="15" y="12" width="2" height="2" fill="#FF0000" />
            <rect x="19" y="12" width="2" height="2" fill="#FF0000" />
          </svg>
        );
      case 'DE':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="8" fill="#000000" />
            <rect y="8" width="36" height="8" fill="#DD0000" />
            <rect y="16" width="36" height="8" fill="#FFCE00" />
          </svg>
        );
      case 'NL':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="8" fill="#AE1C28" />
            <rect y="8" width="36" height="8" fill="#FFFFFF" />
            <rect y="16" width="36" height="8" fill="#21468B" />
          </svg>
        );
      case 'BE':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="12" height="24" fill="#000000" />
            <rect x="12" width="12" height="24" fill="#FAE042" />
            <rect x="24" width="12" height="24" fill="#ED2939" />
          </svg>
        );
      case 'PT':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="14" height="24" fill="#006600" />
            <rect x="14" width="22" height="24" fill="#FF0000" />
            <circle cx="14" cy="12" r="4.5" fill="#FFCC00" />
            <circle cx="14" cy="12" r="2.6" fill="#FF0000" />
          </svg>
        );
      case 'AZ':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="8" fill="#00B5E2" />
            <rect y="8" width="36" height="8" fill="#EF3340" />
            <rect y="16" width="36" height="8" fill="#509E2F" />
            <circle cx="17" cy="12" r="3" fill="#FFFFFF" />
            <circle cx="18" cy="12" r="2.4" fill="#EF3340" />
          </svg>
        );
      case 'GE':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="24" fill="#FFFFFF" />
            <rect x="15.5" width="5" height="24" fill="#FF0000" />
            <rect y="9.5" width="36" height="5" fill="#FF0000" />
          </svg>
        );
      case 'IE':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="12" height="24" fill="#169B62" />
            <rect x="12" width="12" height="24" fill="#FFFFFF" />
            <rect x="24" width="12" height="24" fill="#FF883E" />
          </svg>
        );
      case 'CY':
        return (
          <svg viewBox="0 0 36 24" className="w-full h-full">
            <rect width="36" height="24" fill="#FFFFFF" />
            <ellipse cx="18" cy="11" rx="8" ry="4" fill="#D57800" />
            <path d="M12,17 Q18,19 24,17" stroke="#4E5B31" strokeWidth="1.5" fill="none" />
          </svg>
        );
      default:
        return (
          <div className="w-full h-full flex items-center justify-center bg-[#124a33] text-[#e2bd5d] font-mono text-[10px] font-semibold">
            {iso.slice(0, 2) || '??'}
          </div>
        );
    }
  };

  return (
    <span
      className={`inline-flex overflow-hidden rounded-[3px] border border-white/20 shrink-0 shadow-sm ${dim} ${className}`}
      title={iso}
    >
      {renderSvg()}
    </span>
  );
}
