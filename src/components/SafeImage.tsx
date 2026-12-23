import { useState } from 'react';
import { ImageOff } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  objectPosition?: string;
  fitMode?: 'cover' | 'contain';
  rotateDeg?: 90 | 180 | 270;
  loading?: 'eager' | 'lazy';
  decoding?: 'sync' | 'async';
  fetchPriority?: 'high' | 'low' | 'auto';
}

/**
 * Renders real salon imagery with zero distortion, safe fallback on load error,
 * and exact aspect-preserving CSS rotation for source photos missing EXIF orientation.
 */
export function SafeImage({
  src,
  alt,
  className = '',
  imgClassName = '',
  objectPosition = 'center center',
  fitMode = 'cover',
  rotateDeg,
  loading = 'lazy',
  decoding = 'async',
  fetchPriority,
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-[#F6F7F9] text-[#52565A] p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <ImageOff className="w-6 h-6 text-[#52565A]" aria-hidden="true" />
        <span className="text-xs leading-snug max-w-[200px]">{alt}</span>
      </div>
    );
  }

  if (rotateDeg === 90 || rotateDeg === 270) {
    // Source image lashes_9a6aed3a.jpg is 1280x1707 (3:4 portrait) rotated sideways.
    // Inside a 4:3 container, sizing the inner <img> to 75% width x 133.333% height
    // and rotating ±90deg yields a mathematically exact, uncropped edge-to-edge fit.
    return (
      <div className={`relative overflow-hidden bg-[#F6F7F9] ${className}`}>
        <img
          src={src}
          alt={alt}
          loading={loading}
          decoding={decoding}
          fetchPriority={fetchPriority}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            width: '75%',
            height: '133.3333%',
            maxWidth: 'none',
            transform: `translate(-50%, -50%) rotate(${rotateDeg}deg)`,
            objectFit: fitMode,
            objectPosition,
          }}
          className={imgClassName}
        />
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#F6F7F9] ${className}`}>
      <img
        src={src}
        alt={alt}
        loading={loading}
        decoding={decoding}
        fetchPriority={fetchPriority}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        style={{
          objectFit: fitMode,
          objectPosition,
          transform: rotateDeg ? `rotate(${rotateDeg}deg)` : undefined,
        }}
        className={`w-full h-full block ${imgClassName}`}
      />
    </div>
  );
}
