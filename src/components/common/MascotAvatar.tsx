import React, { useState } from 'react';
import { Bot } from 'lucide-react';
import { ASSETS } from '../../constants/assets';

interface MascotAvatarProps {
  mood?: 'happy' | 'celebrate' | 'thinking';
  size?: 'sm' | 'md' | 'lg';
  alt?: string;
  className?: string;
}

export function MascotAvatar({
  mood = 'happy',
  size = 'md',
  alt = 'Linh vật Bít của BitXanh 12',
  className = '',
}: MascotAvatarProps) {
  const [failed, setFailed] = useState(false);

  const src =
    mood === 'celebrate'
      ? ASSETS.mascotCelebrate
      : mood === 'thinking'
        ? ASSETS.mascotThinking
        : ASSETS.mascotHappy;

  const sizeClass =
    size === 'sm' ? 'w-12 h-12' : size === 'lg' ? 'w-28 h-28' : 'w-16 h-16';

  if (failed) {
    return (
      <div
        className={`${sizeClass} rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center text-brand-600 shrink-0 ${className}`}
        aria-label={alt}
      >
        <Bot className="w-1/2 h-1/2" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} object-contain rounded-xl bg-white select-none shrink-0 ${className}`}
    />
  );
}
