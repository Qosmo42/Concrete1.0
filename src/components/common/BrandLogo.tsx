import React from 'react';

export const CREMASTAMP_LOGO_URL =
  '/assets/aistudio/Gemini_Generated_Image_73z6cg73z6cg73z6_feb8d050.png';

interface BrandLogoProps {
  variant?: 'banner' | 'sidebar' | 'header' | 'pill';
  className?: string;
}

/**
 * Displays the exact uploaded CremaStamp brand logo with aspect-ratio-safe
 * framing so the chameleon mascot and CREAMASTAMP wordmark stay crisp and unclipped.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'header',
  className = '',
}) => {
  if (variant === 'banner') {
    return (
      <div
        className={`w-full overflow-hidden rounded-2xl border border-[#E8DFD3] bg-[#F8F4EC] shadow-xs ${className}`}
      >
        <img
          src={CREMASTAMP_LOGO_URL}
          alt="CremaStamp — Rewards, Refreshed & Loyalty, Simplified"
          className="w-full aspect-[16/9] sm:aspect-[16/8] object-cover object-center block"
        />
      </div>
    );
  }

  if (variant === 'sidebar') {
    return (
      <div
        className={`w-full overflow-hidden rounded-xl border border-[#E8DFD3] bg-[#F8F4EC] shadow-xs ${className}`}
      >
        <img
          src={CREMASTAMP_LOGO_URL}
          alt="CremaStamp"
          className="w-full aspect-[16/9] object-cover object-center block"
        />
      </div>
    );
  }

  if (variant === 'pill') {
    return (
      <div
        className={`inline-flex items-center overflow-hidden rounded-md bg-[#F8F4EC] border border-[#E8DFD3]/60 shrink-0 ${className}`}
      >
        <img
          src={CREMASTAMP_LOGO_URL}
          alt="CremaStamp"
          className="h-7 w-18 object-cover object-center block"
        />
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center overflow-hidden rounded-xl bg-[#F8F4EC] border border-[#E8DFD3] shrink-0 ${className}`}
    >
      <img
        src={CREMASTAMP_LOGO_URL}
        alt="CremaStamp"
        className="h-11 sm:h-12 w-28 sm:w-32 object-cover object-center block"
      />
    </div>
  );
};
