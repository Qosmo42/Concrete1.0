import React from 'react';

export type CountryCode =
  | 'BD'
  | 'US'
  | 'GB'
  | 'CA'
  | 'IN'
  | 'JP'
  | 'SE'
  | 'FR'
  | 'AU'
  | 'KR'
  | 'DE'
  | 'BR'
  | 'SG'
  | 'AE'
  | 'GLOBAL';

const NAME_TO_CODE: Record<string, CountryCode> = {
  bangladesh: 'BD',
  'united states': 'US',
  usa: 'US',
  'united kingdom': 'GB',
  uk: 'GB',
  england: 'GB',
  canada: 'CA',
  india: 'IN',
  japan: 'JP',
  sweden: 'SE',
  france: 'FR',
  australia: 'AU',
  'south korea': 'KR',
  korea: 'KR',
  germany: 'DE',
  brazil: 'BR',
  singapore: 'SG',
  uae: 'AE',
  'united arab emirates': 'AE',
};

export function getCountryCode(countryName: string): CountryCode {
  if (!countryName) return 'GLOBAL';
  return NAME_TO_CODE[countryName.trim().toLowerCase()] || 'GLOBAL';
}

interface CountryFlagProps {
  country: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Crisp vector SVG rounded-corner country flag (no raw emoji icons).
 */
export const CountryFlag: React.FC<CountryFlagProps> = ({
  country,
  size = 'sm',
  className = '',
}) => {
  const code = getCountryCode(country);
  const w = size === 'md' ? 20 : 18;
  const h = size === 'md' ? 14 : 13;

  const renderFlagGraphic = () => {
    switch (code) {
      case 'BD':
        return (
          <>
            <rect width="20" height="14" fill="#006A4E" />
            <circle cx="9.2" cy="7" r="4" fill="#F42A41" />
          </>
        );
      case 'US':
        return (
          <>
            <rect width="20" height="14" fill="#FFFFFF" />
            <rect y="0" width="20" height="2" fill="#B22234" />
            <rect y="4" width="20" height="2" fill="#B22234" />
            <rect y="8" width="20" height="2" fill="#B22234" />
            <rect y="12" width="20" height="2" fill="#B22234" />
            <rect width="9" height="8" fill="#3C3B6E" />
            <circle cx="2.5" cy="2.3" r="0.6" fill="#FFF" />
            <circle cx="5" cy="2.3" r="0.6" fill="#FFF" />
            <circle cx="7.2" cy="2.3" r="0.6" fill="#FFF" />
            <circle cx="3.7" cy="4.3" r="0.6" fill="#FFF" />
            <circle cx="6.2" cy="4.3" r="0.6" fill="#FFF" />
            <circle cx="2.5" cy="6.1" r="0.6" fill="#FFF" />
            <circle cx="5" cy="6.1" r="0.6" fill="#FFF" />
            <circle cx="7.2" cy="6.1" r="0.6" fill="#FFF" />
          </>
        );
      case 'GB':
        return (
          <>
            <rect width="20" height="14" fill="#012169" />
            <path d="M0 0L20 14M20 0L0 14" stroke="#FFF" strokeWidth="2.8" />
            <path d="M0 0L20 14M20 0L0 14" stroke="#C8102E" strokeWidth="1.2" />
            <rect x="8" width="4" height="14" fill="#FFF" />
            <rect y="5" width="20" height="4" fill="#FFF" />
            <rect x="8.8" width="2.4" height="14" fill="#C8102E" />
            <rect y="5.8" width="20" height="2.4" fill="#C8102E" />
          </>
        );
      case 'CA':
        return (
          <>
            <rect width="20" height="14" fill="#FFFFFF" />
            <rect width="4.8" height="14" fill="#D80621" />
            <rect x="15.2" width="4.8" height="14" fill="#D80621" />
            <path d="M10 3.2L11 5.6L12.8 5.2L11.9 7.2L13.1 8L11.2 8.7L11.3 10.6H8.7L8.8 8.7L6.9 8L8.1 7.2L7.2 5.2L9 5.6Z" fill="#D80621" />
          </>
        );
      case 'IN':
        return (
          <>
            <rect width="20" height="4.7" fill="#FF9933" />
            <rect y="4.7" width="20" height="4.6" fill="#FFFFFF" />
            <rect y="9.3" width="20" height="4.7" fill="#138808" />
            <circle cx="10" cy="7" r="1.8" fill="none" stroke="#000080" strokeWidth="0.65" />
            <circle cx="10" cy="7" r="0.45" fill="#000080" />
          </>
        );
      case 'JP':
        return (
          <>
            <rect width="20" height="14" fill="#FFFFFF" />
            <circle cx="10" cy="7" r="3.8" fill="#BC002D" />
          </>
        );
      case 'SE':
        return (
          <>
            <rect width="20" height="14" fill="#006AA7" />
            <rect x="6" width="2.8" height="14" fill="#FECC00" />
            <rect y="5.6" width="20" height="2.8" fill="#FECC00" />
          </>
        );
      case 'FR':
        return (
          <>
            <rect width="6.7" height="14" fill="#002395" />
            <rect x="6.7" width="6.6" height="14" fill="#FFFFFF" />
            <rect x="13.3" width="6.7" height="14" fill="#ED2939" />
          </>
        );
      case 'AU':
        return (
          <>
            <rect width="20" height="14" fill="#00008B" />
            <rect width="9" height="7" fill="#012169" />
            <path d="M0 0L9 7M9 0L0 7" stroke="#FFF" strokeWidth="1.2" />
            <rect x="3.8" width="1.4" height="7" fill="#FFF" />
            <rect y="2.8" width="9" height="1.4" fill="#FFF" />
            <rect x="4.1" width="0.8" height="7" fill="#C8102E" />
            <rect y="3.1" width="9" height="0.8" fill="#C8102E" />
            <circle cx="15" cy="4.2" r="0.9" fill="#FFF" />
            <circle cx="16.8" cy="7" r="0.8" fill="#FFF" />
            <circle cx="14.2" cy="10" r="1" fill="#FFF" />
            <circle cx="5.2" cy="10.4" r="1.1" fill="#FFF" />
          </>
        );
      case 'KR':
        return (
          <>
            <rect width="20" height="14" fill="#FFFFFF" />
            <circle cx="10" cy="7" r="3.4" fill="#CD2E3A" />
            <path d="M6.6 7a3.4 3.4 0 0 0 6.8 0c0 1-.8 1.7-1.7 1.7S10 8 10 7s-.8-1.7-1.7-1.7S6.6 6 6.6 7Z" fill="#0047A0" />
            <rect x="3" y="2.5" width="2.2" height="0.7" fill="#18181B" transform="rotate(-35 4 3)" />
            <rect x="14.8" y="10.8" width="2.2" height="0.7" fill="#18181B" transform="rotate(-35 16 11)" />
          </>
        );
      case 'DE':
        return (
          <>
            <rect width="20" height="4.7" fill="#111827" />
            <rect y="4.7" width="20" height="4.6" fill="#DD0000" />
            <rect y="9.3" width="20" height="4.7" fill="#FFCE00" />
          </>
        );
      case 'BR':
        return (
          <>
            <rect width="20" height="14" fill="#009B3A" />
            <polygon points="10,2 18,7 10,12 2,7" fill="#FEDF00" />
            <circle cx="10" cy="7" r="2.7" fill="#002776" />
          </>
        );
      case 'SG':
        return (
          <>
            <rect width="20" height="7" fill="#ED2939" />
            <rect y="7" width="20" height="7" fill="#FFFFFF" />
            <circle cx="5.2" cy="3.6" r="2.1" fill="#FFFFFF" />
            <circle cx="5.9" cy="3.6" r="1.8" fill="#ED2939" />
          </>
        );
      case 'AE':
        return (
          <>
            <rect width="20" height="4.7" fill="#00732F" />
            <rect y="4.7" width="20" height="4.6" fill="#FFFFFF" />
            <rect y="9.3" width="20" height="4.7" fill="#111827" />
            <rect width="5.2" height="14" fill="#FF0000" />
          </>
        );
      default:
        return (
          <>
            <rect width="20" height="14" fill="#E6EBE8" />
            <circle cx="10" cy="7" r="4.5" fill="none" stroke="#16A36A" strokeWidth="1.2" />
            <ellipse cx="10" cy="7" rx="2.1" ry="4.5" fill="none" stroke="#16A36A" strokeWidth="1" />
            <line x1="5.6" y1="7" x2="14.4" y2="7" stroke="#16A36A" strokeWidth="1" />
          </>
        );
    }
  };

  return (
    <svg
      width={w}
      height={h}
      viewBox="0 0 20 14"
      className={`country-flag-svg ${className}`}
      role="img"
      aria-label={`${country} flag`}
    >
      <clipPath id={`cf-${code}-${size}`}>
        <rect width="20" height="14" rx="2.5" />
      </clipPath>
      <g clipPath={`url(#cf-${code}-${size})`}>{renderFlagGraphic()}</g>
      <rect
        x="0.35"
        y="0.35"
        width="19.3"
        height="13.3"
        rx="2.3"
        fill="none"
        stroke="rgba(24,34,31,0.12)"
        strokeWidth="0.7"
      />
    </svg>
  );
};
