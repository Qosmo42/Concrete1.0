import { useState } from 'react';
import { Compass } from 'lucide-react';

interface MediaImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function MediaImage({ src, alt, className = '', fallbackTitle }: MediaImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0C3F2B] via-[#073121] to-[#041E14] text-[#D5B16C]/70 p-6 ${className}`}
      >
        <Compass className="w-8 h-8 mb-2 stroke-[1.25]" aria-hidden="true" />
        {fallbackTitle ? (
          <span className="font-display text-lg text-[#F5F1E8]/80 text-center">
            {fallbackTitle}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
