import { useEffect, useState } from 'react';
import { CarFront } from 'lucide-react';
import { cn } from '../lib/utils.ts';
import type { Car } from '../types/index.ts';
import { VehicleSilhouette } from './VehicleSilhouette.tsx';

interface VehicleImageProps {
  src?: string;
  alt: string;
  car?: Car;
  compact?: boolean;
  className?: string;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
}

export function VehicleImage({
  src,
  alt,
  car,
  compact = false,
  className,
  loading = 'lazy',
  fetchPriority = 'auto',
}: VehicleImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    if (car) {
      return <VehicleSilhouette car={car} compact={compact} className={className} />;
    }
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          'flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#181822] via-[#101016] to-[#0B0B0F] text-zinc-500 p-6 text-center',
          className,
        )}
      >
        <CarFront className="h-8 w-8 text-zinc-600" aria-hidden="true" />
        <span className="text-xs text-zinc-400 line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn('object-cover object-center', className)}
    />
  );
}
