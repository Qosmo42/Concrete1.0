import React from 'react';

interface BrandLogoProps {
  siteName?: string;
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ siteName = 'Prem Editor', compact = false }) => {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width={compact ? 26 : 30}
        height={compact ? 26 : 30}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="7" fill="#111318" />
        <path
          d="M9 22V10H15.2C18.1 10 20 11.7 20 14.3C20 16.9 18.1 18.6 15.2 18.6H12.2V22H9ZM12.2 16H14.9C16.2 16 17 15.3 17 14.3C17 13.3 16.2 12.6 14.9 12.6H12.2V16Z"
          fill="#FFFFFF"
        />
        <rect x="21.5" y="10" width="3" height="12" rx="1" fill="#1D4ED8" />
      </svg>
      <span className="font-display font-bold tracking-tight text-[#111318] text-[1.15rem] leading-none">
        {siteName}
      </span>
    </span>
  );
};
