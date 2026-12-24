import React from 'react';

interface BrandLogoProps {
  greenWave?: boolean;
  stacked?: boolean;
  className?: string;
}

/**
 * Exact symmetrical 7-element soundwave logo (dot · short · med · tall · med · short · dot)
 * matching pasted.png.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  greenWave = false,
  stacked = false,
  className = '',
}) => {
  return (
    <span
      className={`brand-logo ${greenWave ? 'brand-logo--green' : ''} ${
        stacked ? 'brand-logo--stacked' : ''
      } ${className}`}
    >
      <svg
        className="brand-wave-svg"
        width={stacked ? 32 : 26}
        height={stacked ? 26 : 21}
        viewBox="0 0 30 24"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="2" cy="12" r="1.45" fill="currentColor" opacity="0.88" />
        <rect x="5.3" y="7.8" width="2.4" height="8.4" rx="1.2" fill="currentColor" />
        <rect x="9.5" y="4.6" width="2.45" height="14.8" rx="1.22" fill="currentColor" />
        <rect x="13.78" y="1.6" width="2.55" height="20.8" rx="1.28" fill="currentColor" />
        <rect x="18.1" y="4.6" width="2.45" height="14.8" rx="1.22" fill="currentColor" />
        <rect x="22.3" y="7.8" width="2.4" height="8.4" rx="1.2" fill="currentColor" />
        <circle cx="28" cy="12" r="1.45" fill="currentColor" opacity="0.88" />
      </svg>
      <span className="brand-wordmark">Talk2Stranger</span>
    </span>
  );
};
