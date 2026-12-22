import { useState } from 'react';
import type { JobPlatform } from '../types';

export function Pulse24Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="p36g1" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="55%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="12" fill="rgba(15,23,42,0.9)" stroke="rgba(56,189,248,0.35)" />
      <circle cx="20" cy="20" r="11" stroke="url(#p36g1)" strokeWidth="2.4" strokeDasharray="52 16" strokeLinecap="round" />
      <path d="M20 12.5V20L25.5 23.5" stroke="#F8FAFC" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="30" cy="11" r="3" fill="#34D399" />
    </svg>
  );
}

const PALETTES: Array<[string, string]> = [
  ['#0284C7', '#38BDF8'],
  ['#4F46E5', '#818CF8'],
  ['#059669', '#34D399'],
  ['#7C3AED', '#A78BFA'],
  ['#EA580C', '#FB923C'],
];

const LOGO_DOMAIN_ALIASES: Record<string, string> = {
  'tcs.com': 'www.tcs.com',
  'hcltech.com': 'www.hcltech.com',
  'infosys.com': 'www.infosys.com',
  'wipro.com': 'www.wipro.com',
  'accenture.com': 'www.accenture.com',
  'cognizant.com': 'www.cognizant.com',
  'capgemini.com': 'www.capgemini.com',
};

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Renders real company logo from employer domain (Google high-res favicon -> DuckDuckGo icon fallback)
 * inside a crisp contrast badge, falling back gracefully to a geometric brand mark when tiny/generic/offline.
 */
export function CompanyAbstractMark({
  company,
  domain,
  size = 42,
}: {
  company: string;
  domain?: string;
  size?: number;
}) {
  const rawDomain = domain?.trim().toLowerCase();
  const resolvedDomain = rawDomain ? LOGO_DOMAIN_ALIASES[rawDomain] || rawDomain : undefined;
  const [tier, setTier] = useState<'google' | 'ddg' | 'svg'>(resolvedDomain ? 'google' : 'svg');

  const hash = hashString(company || 'Pulse');
  const [primary, secondary] = PALETTES[hash % PALETTES.length];
  const initial = (company || 'P').trim().charAt(0).toUpperCase();

  if (resolvedDomain && tier !== 'svg') {
    const src =
      tier === 'google'
        ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(resolvedDomain)}&sz=128`
        : `https://icons.duckduckgo.com/ip3/${encodeURIComponent(resolvedDomain)}.ico`;

    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: 12,
          background: 'rgba(255, 255, 255, 0.96)',
          border: '1px solid rgba(255, 255, 255, 0.35)',
          boxShadow: '0 8px 18px -8px rgba(0, 0, 0, 0.55)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          flexShrink: 0,
        }}
      >
        <img
          src={src}
          alt={`${company} logo`}
          width={Math.round(size * 0.68)}
          height={Math.round(size * 0.68)}
          loading="lazy"
          style={{ objectFit: 'contain', display: 'block' }}
          onLoad={(e) => {
            // Reject 16x16 generic placeholder globes/icons in favor of clean vector brand mark
            if (e.currentTarget.naturalWidth <= 16) {
              setTier(tier === 'google' ? 'ddg' : 'svg');
            }
          }}
          onError={() => setTier(tier === 'google' ? 'ddg' : 'svg')}
        />
      </div>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={`cg-${hash}`} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={primary} />
          <stop offset="100%" stopColor={secondary} />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="11" fill={`url(#cg-${hash})`} stroke="rgba(255,255,255,0.22)" />
      <text
        x="20"
        y="25.5"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="17"
        fontWeight="800"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        {initial}
      </text>
    </svg>
  );
}

export function PlatformMark({ platform }: { platform: JobPlatform }) {
  const styles: Record<JobPlatform, { bg: string; color: string; glyph: string }> = {
    'Direct ATS': { bg: 'rgba(251, 191, 36, 0.14)', color: '#FDE68A', glyph: '✦' },
    'Y Combinator': { bg: 'rgba(249, 115, 22, 0.16)', color: '#FDBA74', glyph: 'Y' },
    RemoteOK: { bg: 'rgba(244, 63, 94, 0.15)', color: '#FDA4AF', glyph: 'R' },
    WeWorkRemotely: { bg: 'rgba(239, 68, 68, 0.15)', color: '#FCA5A5', glyph: 'W' },
    Remotive: { bg: 'rgba(16, 185, 129, 0.15)', color: '#6EE7B7', glyph: 'Re' },
    Himalayas: { bg: 'rgba(139, 92, 246, 0.15)', color: '#C4B5FD', glyph: 'H' },
    Jobicy: { bg: 'rgba(14, 165, 233, 0.15)', color: '#7DD3FC', glyph: 'J' },
    Arbeitnow: { bg: 'rgba(56, 189, 248, 0.14)', color: '#BAE6FD', glyph: 'A' },
    LinkedIn: { bg: 'rgba(56, 189, 248, 0.14)', color: '#7DD3FC', glyph: 'in' },
    Shine: { bg: 'rgba(168, 85, 247, 0.16)', color: '#D8B4FE', glyph: 'S' },
    Naukri: { bg: 'rgba(96, 165, 250, 0.14)', color: '#93C5FD', glyph: 'N' },
    Glassdoor: { bg: 'rgba(52, 211, 153, 0.14)', color: '#6EE7B7', glyph: 'G' },
    Indeed: { bg: 'rgba(129, 140, 248, 0.16)', color: '#A5B4FC', glyph: 'i' },
    'Custom Feed': { bg: 'rgba(45, 212, 191, 0.16)', color: '#5EEAD4', glyph: '⚡' },
  };
  const s = styles[platform] || styles['Direct ATS'];

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '2px 7px 2px 3px',
        borderRadius: '999px',
        background: s.bg,
        color: s.color,
        fontSize: '0.68rem',
        fontWeight: 700,
        flexShrink: 0,
      }}
    >
      <span
        style={{
          width: 15,
          height: 15,
          borderRadius: '50%',
          background: 'rgba(6, 9, 19, 0.65)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '0.62rem',
          fontWeight: 800,
        }}
      >
        {s.glyph}
      </span>
      {platform}
    </span>
  );
}
