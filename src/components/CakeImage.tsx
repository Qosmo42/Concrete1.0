import { useState } from 'react';
import { CakeSlice } from 'lucide-react';

interface CakeImageProps {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
}

export function CakeImage({ src, alt, className = '', priority = false }: CakeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F8F4EE] to-[#EFE8DC] dark:from-[#1D1310] dark:to-[#271A16] text-[#6B625B] dark:text-[#BFAEA6] p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <CakeSlice className="w-8 h-8 text-[#47180e]/75 dark:text-[#E8A889]/80 mb-2" strokeWidth={1.5} />
        <span className="text-xs font-medium text-[#1A1715]/80 dark:text-[#F5EFEA]/85 line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={priority ? 'eager' : 'lazy'}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
