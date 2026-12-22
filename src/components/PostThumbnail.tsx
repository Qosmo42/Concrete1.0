import React, { useState } from 'react';
import { Camera, Film, Layers, Smartphone, Wrench } from 'lucide-react';
import { getSafeHref } from '../utils/sanitize';

interface PostThumbnailProps {
  src?: string;
  alt: string;
  categorySlug: string;
  title: string;
  className?: string;
  priority?: boolean;
}

const FALLBACK_PALETTES: Record<string, { bg: string; fg: string; accent: string }> = {
  'ai-video-prompts': { bg: '#161922', fg: '#F4F5F7', accent: '#3B82F6' },
  'ai-photo-prompts': { bg: '#ECEEF2', fg: '#151820', accent: '#1D4ED8' },
  templates: { bg: '#F2F1EE', fg: '#1C1B19', accent: '#334155' },
  'ai-tools': { bg: '#E9EEF7', fg: '#111827', accent: '#1D4ED8' },
  tech: { bg: '#1E2430', fg: '#F2F4F8', accent: '#60A5FA' },
};

function CategoryGlyph({ slug, color }: { slug: string; color: string }) {
  const cls = 'w-6 h-6';
  switch (slug) {
    case 'ai-video-prompts':
      return <Film className={cls} style={{ color }} strokeWidth={1.6} />;
    case 'ai-photo-prompts':
      return <Camera className={cls} style={{ color }} strokeWidth={1.6} />;
    case 'templates':
      return <Layers className={cls} style={{ color }} strokeWidth={1.6} />;
    case 'ai-tools':
      return <Wrench className={cls} style={{ color }} strokeWidth={1.6} />;
    default:
      return <Smartphone className={cls} style={{ color }} strokeWidth={1.6} />;
  }
}

export const PostThumbnail: React.FC<PostThumbnailProps> = ({
  src,
  alt,
  categorySlug,
  title,
  className = '',
  priority = false,
}) => {
  const [failed, setFailed] = useState(false);
  const safeSrc = src ? getSafeHref(src, '') : '';
  const showImage = Boolean(safeSrc) && !failed;
  const palette = FALLBACK_PALETTES[categorySlug] || {
    bg: '#F2F3F5',
    fg: '#111318',
    accent: '#1D4ED8',
  };

  if (showImage) {
    return (
      <div className={`relative overflow-hidden bg-[#ECEEF2] ${className}`}>
        <img
          src={safeSrc}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden flex flex-col justify-between p-6 ${className}`}
      style={{ backgroundColor: palette.bg, color: palette.fg }}
      role="img"
      aria-label={alt}
    >
      <div className="flex items-center justify-between">
        <CategoryGlyph slug={categorySlug} color={palette.accent} />
        <span className="font-mono text-[11px] opacity-60 tracking-wide">
          {categorySlug.replace(/-/g, ' ')}
        </span>
      </div>
      <div className="pt-6">
        <p className="font-display font-semibold text-base leading-snug line-clamp-2 opacity-90">
          {title}
        </p>
      </div>
      <div
        className="w-12 h-[2px] mt-4 opacity-70"
        style={{ backgroundColor: palette.accent }}
        aria-hidden="true"
      />
    </div>
  );
};
