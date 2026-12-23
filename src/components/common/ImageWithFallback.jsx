import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '../../utils/cn';
import { Skeleton } from './Skeleton';

export function ImageWithFallback({
  src,
  alt,
  width,
  height,
  className = '',
  containerClassName = '',
}) {
  const [status, setStatus] = useState('loading');

  return (
    <div className={cn('relative overflow-hidden bg-elevated', containerClassName)}>
      {status === 'loading' && <Skeleton className="absolute inset-0 h-full w-full rounded-none" />}

      {status === 'error' ? (
        <div
          role="img"
          aria-label={alt}
          className={cn(
            'flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-surface via-elevated to-bg p-4 text-center',
            className
          )}
        >
          <ImageOff className="h-6 w-6 text-text-muted/60" aria-hidden="true" />
          <span className="line-clamp-2 text-xs font-medium text-text-muted">{alt}</span>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          width={width}
          height={height}
          loading="lazy"
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('error')}
          className={cn(
            'h-full w-full object-cover transition-opacity duration-300',
            status === 'loaded' ? 'opacity-100' : 'opacity-0',
            className
          )}
        />
      )}
    </div>
  );
}
