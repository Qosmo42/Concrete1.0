import { useState } from 'react';
import { Music } from 'lucide-react';

interface AlbumArtProps {
  src?: string;
  alt: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AlbumArtProps['size']>, string> = {
  sm: 'w-9 h-9 rounded-md',
  md: 'w-12 h-12 rounded-lg',
  lg: 'w-16 h-16 rounded-xl',
  xl: 'w-64 h-64 sm:w-72 sm:h-72 rounded-2xl',
};

const ICON_SIZES: Record<NonNullable<AlbumArtProps['size']>, number> = {
  sm: 15,
  md: 18,
  lg: 24,
  xl: 56,
};

export function AlbumArt({ src, alt, size = 'md', className = '' }: AlbumArtProps) {
  const [hasError, setHasError] = useState(false);

  if (src && !hasError) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setHasError(true)}
        className={`${SIZE_CLASSES[size]} object-cover shrink-0 border border-[var(--border-subtle)] bg-[var(--bg-subtle)] ${className}`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${SIZE_CLASSES[size]} shrink-0 flex items-center justify-center bg-gradient-to-br from-[#2A2338] via-[#1D2537] to-[#3B2320] text-[#F4E9E4] border border-[var(--border-subtle)] ${className}`}
    >
      <Music size={ICON_SIZES[size]} strokeWidth={1.75} className="opacity-85" />
    </div>
  );
}
