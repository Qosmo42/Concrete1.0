import { CSSProperties, useMemo } from 'react';
import { ThemeSettings } from '../lib/themes';

interface FestiveBackdropProps {
  theme: ThemeSettings;
}

export function FestiveBackdrop({ theme }: FestiveBackdropProps) {
  const isDark = theme.themeSurfaceMode === 'dark';

  const snowflakes = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => {
        const size = 2.5 + ((i * 7) % 5);
        const left = (i * 3.6 + 1.2) % 99;
        const duration = 12 + ((i * 3) % 13);
        const delay = -((i * 2.1) % 18);
        const drift = `${(i % 2 === 0 ? 1 : -1) * (16 + ((i * 5) % 28))}px`;
        const opacity = (isDark ? 0.25 + ((i * 11) % 45) / 100 : 0.32 + ((i * 7) % 28) / 100).toFixed(2);
        return { id: i, size, left, duration, delay, drift, opacity };
      }),
    [isDark]
  );

  const bulbs = useMemo(() => {
    const palette = [theme.themeAccent || '#E2BD5D', '#DC2626', '#E2BD5D', '#10B981'];
    return Array.from({ length: 22 }, (_, i) => ({
      x: i * 68 + 20,
      y: 11 + (i % 2 === 0 ? 12 : 4),
      color: palette[i % palette.length],
      delay: `${(i * 0.29).toFixed(2)}s`,
    }));
  }, [theme.themeAccent]);

  if (!theme.festiveMode) return null;

  return (
    <>
      {theme.lightsEnabled && (
        <div
          className="pointer-events-none fixed top-14 left-0 right-0 z-30 h-8 overflow-hidden opacity-85"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 1480 34"
            preserveAspectRatio="none"
            className="w-full h-full"
          >
            <path
              d="M0,7 Q74,26 148,7 T296,7 T444,7 T592,7 T740,7 T888,7 T1036,7 T1184,7 T1332,7 T1480,7"
              fill="none"
              stroke={isDark ? 'rgba(226,189,93,0.42)' : 'rgba(17,24,39,0.22)'}
              strokeWidth="1.4"
            />
            {bulbs.map((b, idx) => (
              <g key={idx}>
                <circle
                  cx={b.x}
                  cy={b.y}
                  r="6"
                  fill={b.color}
                  opacity={isDark ? '0.28' : '0.2'}
                  className="sv-bulb"
                  style={{ animationDelay: b.delay }}
                />
                <circle
                  cx={b.x}
                  cy={b.y}
                  r="2.4"
                  fill={b.color}
                  className="sv-bulb"
                  style={{ animationDelay: b.delay }}
                />
              </g>
            ))}
          </svg>
        </div>
      )}

      {theme.snowEnabled && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-hidden="true">
          {snowflakes.map((flake) => (
            <span
              key={flake.id}
              className="sv-snowflake"
              style={
                {
                  width: `${flake.size}px`,
                  height: `${flake.size}px`,
                  left: `${flake.left}%`,
                  animationDuration: `${flake.duration}s`,
                  animationDelay: `${flake.delay}s`,
                  '--sv-snow-drift': flake.drift,
                  '--sv-snow-op': flake.opacity,
                  '--sv-snow-color': isDark ? '#F8FAFC' : '#94A3B8',
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}

      {theme.ornamentsEnabled && (
        <div
          className={`pointer-events-none fixed bottom-0 left-0 right-0 z-0 flex justify-between px-3 sm:px-6 ${
            isDark ? 'opacity-28' : 'opacity-16'
          }`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 120 160" className="w-24 sm:w-32 h-auto text-[#14532D]">
            <polygon points="60,8 28,62 92,62" fill="currentColor" />
            <polygon points="60,34 20,98 100,98" fill="currentColor" />
            <polygon points="60,64 12,140 108,140" fill="currentColor" />
            <rect x="52" y="140" width="16" height="18" fill="#5C3B1E" />
            <circle cx="60" cy="8" r="4.5" fill="#E2BD5D" />
            <circle cx="44" cy="78" r="3" fill={theme.themeAccent || '#DC2626'} />
            <circle cx="76" cy="92" r="3" fill="#E2BD5D" />
            <circle cx="38" cy="122" r="3.5" fill="#E2BD5D" />
            <circle cx="74" cy="124" r="3.5" fill="#DC2626" />
          </svg>
          <svg viewBox="0 0 120 160" className="w-24 sm:w-32 h-auto text-[#14532D]">
            <polygon points="60,8 28,62 92,62" fill="currentColor" />
            <polygon points="60,34 20,98 100,98" fill="currentColor" />
            <polygon points="60,64 12,140 108,140" fill="currentColor" />
            <rect x="52" y="140" width="16" height="18" fill="#5C3B1E" />
            <circle cx="60" cy="8" r="4.5" fill="#E2BD5D" />
            <circle cx="74" cy="72" r="3" fill={theme.themeAccent || '#DC2626'} />
            <circle cx="46" cy="96" r="3" fill="#E2BD5D" />
            <circle cx="80" cy="120" r="3.5" fill="#E2BD5D" />
            <circle cx="44" cy="126" r="3.5" fill="#DC2626" />
          </svg>
        </div>
      )}
    </>
  );
}
