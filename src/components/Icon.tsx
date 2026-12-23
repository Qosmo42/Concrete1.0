import { useState } from 'react';
import { assetUrl, type IconName } from '../data/siteData';

const ICON_PATHS: Record<IconName, string> = {
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  drop: 'm7 10 5 5 5-5',
  down: 'M12 4v15m-6-6 6 6 6-6',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'm6 6 12 12M18 6 6 18',
  search: 'M21 21l-5.2-5.2M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
  plus: 'M5 12h14M12 5v14',
  phone:
    'M7 3H4.5A1.5 1.5 0 0 0 3 4.6C3.8 13.4 10.6 20.2 19.4 21A1.5 1.5 0 0 0 21 19.5V17l-5-2-1.5 2a13.5 13.5 0 0 1-7.5-7.5L9 8 7 3Z',
  whatsapp:
    'M12 3a9 9 0 0 0-7.79 13.5L3 21l4.66-1.22A9 9 0 1 0 12 3Zm4.42 12.66c-.19.53-1.1 1.02-1.52 1.08-.39.06-.88.08-1.42-.09-.33-.1-.75-.24-1.29-.47-2.27-.98-3.75-3.27-3.86-3.42-.11-.15-.92-1.22-.92-2.33s.58-1.65.79-1.88c.2-.22.45-.28.6-.28h.43c.14 0 .32-.05.5.38.19.45.64 1.56.69 1.67.06.11.09.24.02.39-.08.15-.11.24-.23.37-.11.13-.24.3-.34.4-.11.11-.23.24-.1.47.13.22.59.97 1.26 1.57.87.77 1.6 1.01 1.82 1.12.23.11.36.09.49-.06.13-.15.56-.65.71-.88.15-.22.3-.19.51-.11.2.07 1.3.61 1.52.72.22.11.37.17.43.26.05.09.05.53-.13 1.05Z',
  pin: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 0 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  mail: 'M3.5 6h17v12h-17V6Zm.5 1 8 6 8-6',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0c2.6 2.6 4 5.6 4 9s-1.4 6.4-4 9m0-18c-2.6 2.6-4 5.6-4 9s1.4 6.4 4 9M3.5 12h17',
  check: 'm5 12 4 4L19 6',
  pause: 'M9 5v14m6-14v14',
  play: 'm8 5 12 7-12 7Z',
  tools:
    'm14.5 6.5 3 3 4-4a5 5 0 0 1-6.5 6.5l-8 8a2.1 2.1 0 0 1-3-3l8-8A5 5 0 0 1 18.5 2.5l-4 4ZM3 3l3 1 4 4-2 2-4-4-1-3Zm13 11 5 5-2 2-5-5',
  spin: 'M20.5 9a9 9 0 0 0-15-3L3 9m0-5v5h5m-4.5 6a9 9 0 0 0 15 3l2.5-3m0 5v-5h-5m0-3a4 4 0 1 1-2-3.46',
  water:
    'M12 2.5c2.7 4 6.5 7.9 6.5 12A6.5 6.5 0 0 1 5.5 14.5c0-4.1 3.8-8 6.5-12Zm-3 12a3 3 0 0 0 3 3',
  vibration:
    'M4.5 4a12 12 0 0 0 0 16m15-16a12 12 0 0 1 0 16M7.5 7a7.5 7.5 0 0 0 0 10m9-10a7.5 7.5 0 0 1 0 10m-2-5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  warning:
    'M10.4 4.3 2.6 18a1.8 1.8 0 0 0 1.6 2.7h15.6a1.8 1.8 0 0 0 1.6-2.7L13.6 4.3a1.8 1.8 0 0 0-3.2 0ZM12 9v4m0 3.5h.01',
};

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      className={name === 'arrow' ? 'rtl:-scale-x-100' : undefined}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

export function BrandMark({ large = false }: { large?: boolean }) {
  return (
    <span
      className={`inline-flex min-w-0 items-center gap-1.5 text-start leading-none sm:gap-2 sm:leading-tight ${
        large ? 'sm:gap-3' : ''
      }`}
    >
      <img
        src="/fazal-mark.svg"
        alt=""
        className={`shrink-0 ${large ? 'size-12 sm:size-14' : 'size-8 sm:size-10'}`}
      />
      <span className="grid gap-0.5 sm:gap-1">
        <span
          className={`whitespace-nowrap font-bold text-[#0b57d0] ${
            large ? 'text-[29px] sm:text-[34px]' : 'text-[18px] sm:text-2xl'
          }`}
        >
          Fazal
        </span>
        <span className="whitespace-nowrap text-xs font-semibold text-[#174ea6] sm:text-sm">
          A/C Shop
        </span>
      </span>
    </span>
  );
}

interface RepairImageProps {
  name: string;
  alt: string;
  className?: string;
  eager?: boolean;
  small?: string;
  medium?: string;
  format?: 'webp' | 'png';
  width?: number;
  height?: number;
  fetchPriority?: 'high' | 'low' | 'auto';
}

export function RepairImage({
  name,
  alt,
  className = '',
  eager = false,
  small,
  medium,
  format = 'webp',
  width,
  height,
  fetchPriority,
}: RepairImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return alt ? (
      <span
        className={`${className} grid place-items-center bg-[#eef1f5] p-3 text-center text-sm text-[#3c4043]`}
      >
        {alt}
      </span>
    ) : null;
  }

  const img = (
    <img
      src={assetUrl(name, format)}
      alt={alt}
      className={className}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={fetchPriority}
      decoding="async"
      width={width}
      height={height}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );

  if (small || medium) {
    return (
      <picture>
        {small && <source media="(max-width: 599px)" srcSet={assetUrl(small)} />}
        {medium && (
          <source media="(min-width: 600px) and (max-width: 1023px)" srcSet={assetUrl(medium)} />
        )}
        {img}
      </picture>
    );
  }

  return img;
}
