import React, { useEffect, useState } from 'react';
import { getSignedFileUrl, isStorageFilePath } from '../lib/supabaseStorage';

interface AvatarImgProps {
  src: string;
  alt: string;
  fallbackText?: string;
  className?: string;
}

export function AvatarImg({ src, alt, fallbackText = 'LO', className = 'w-8 h-8 rounded-full object-cover' }: AvatarImgProps) {
  const [failed, setFailed] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState<string>(() => (isStorageFilePath(src) ? '' : src));

  useEffect(() => {
    let active = true;
    setFailed(false);

    if (!src) {
      setResolvedSrc('');
      return () => {
        active = false;
      };
    }

    if (!isStorageFilePath(src)) {
      setResolvedSrc(src);
      return () => {
        active = false;
      };
    }

    setResolvedSrc('');
    getSignedFileUrl(src).then((res) => {
      if (!active) return;
      if (res.error || !res.url) {
        setFailed(true);
        return;
      }
      setResolvedSrc(res.url);
    });

    return () => {
      active = false;
    };
  }, [src]);

  if (failed || !src || !resolvedSrc) {
    return (
      <div
        className={`${className} bg-primary-container text-on-primary-container flex items-center justify-center font-display text-xs font-semibold select-none`}
        aria-label={alt}
      >
        {fallbackText}
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
