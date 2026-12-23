import { useId } from 'react';
import type { BirdType, PigType } from '../game/types';

interface BirdPortraitProps {
  type: BirdType;
  className?: string;
  title?: string;
}

function getTailColor(type: BirdType): string {
  switch (type) {
    case 'chuck':
    case 'bomb':
    case 'bubbles':
      return '#1e293b';
    case 'blues':
      return '#0369a1';
    case 'matilda':
      return '#cbd5e1';
    case 'terence':
      return '#450a0a';
    case 'hal':
      return '#14532d';
    case 'stella':
      return '#9d174d';
    case 'silver':
      return '#475569';
    default:
      return '#7f1d1d';
  }
}

export function BirdPortrait({ type, className = 'h-8 w-8', title }: BirdPortraitProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `ff-bird-${type}-${uid}`;

  return (
    <svg
      viewBox="-46 -50 96 96"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <defs>
        {type === 'red' && (
          <radialGradient id={gradId} cx="35%" cy="32%" r="70%">
            <stop offset="0%" stopColor="#ff6b6b" />
            <stop offset="100%" stopColor="#c91d2b" />
          </radialGradient>
        )}
        {type === 'chuck' && (
          <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="55%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#eab308" />
          </linearGradient>
        )}
        {type === 'bomb' && (
          <radialGradient id={gradId} cx="35%" cy="32%" r="70%">
            <stop offset="0%" stopColor="#475569" />
            <stop offset="100%" stopColor="#0f172a" />
          </radialGradient>
        )}
        {type === 'blues' && (
          <radialGradient id={gradId} cx="35%" cy="32%" r="70%">
            <stop offset="0%" stopColor="#7dd3fc" />
            <stop offset="100%" stopColor="#0284c7" />
          </radialGradient>
        )}
        {type === 'matilda' && (
          <radialGradient id={gradId} cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#e2e8f0" />
          </radialGradient>
        )}
        {type === 'terence' && (
          <radialGradient id={gradId} cx="35%" cy="30%" r="72%">
            <stop offset="0%" stopColor="#b91c1c" />
            <stop offset="100%" stopColor="#5c0d16" />
          </radialGradient>
        )}
        {type === 'hal' && (
          <radialGradient id={gradId} cx="35%" cy="32%" r="70%">
            <stop offset="0%" stopColor="#4ade80" />
            <stop offset="100%" stopColor="#15803d" />
          </radialGradient>
        )}
        {type === 'bubbles' && (
          <radialGradient id={gradId} cx="35%" cy="30%" r="72%">
            <stop offset="0%" stopColor="#fdba74" />
            <stop offset="100%" stopColor="#ea580c" />
          </radialGradient>
        )}
        {type === 'stella' && (
          <radialGradient id={gradId} cx="35%" cy="30%" r="72%">
            <stop offset="0%" stopColor="#f9a8d4" />
            <stop offset="100%" stopColor="#db2777" />
          </radialGradient>
        )}
        {type === 'silver' && (
          <radialGradient id={gradId} cx="35%" cy="30%" r="72%">
            <stop offset="0%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#64748b" />
          </radialGradient>
        )}
      </defs>

      {/* Sibling triplet silhouettes peeking behind The Blues (Jay, Jake & Jim) */}
      {type === 'blues' && (
        <g opacity="0.92">
          <circle cx="-18" cy="-10" r="11" fill="#0ea5e9" stroke="#0f172a" strokeWidth="2.4" />
          <circle cx="15" cy="-12" r="10.5" fill="#38bdf8" stroke="#0f172a" strokeWidth="2.4" />
          <circle cx="-21" cy="-11" r="2.6" fill="#fff" />
          <circle cx="-14" cy="-11" r="2.6" fill="#fff" />
          <circle cx="-20.5" cy="-11" r="1.2" fill="#0f172a" />
          <circle cx="-13.5" cy="-11" r="1.2" fill="#0f172a" />
        </g>
      )}

      {/* Tail feathers */}
      <g fill={getTailColor(type)} stroke="#0f172a" strokeWidth="2.5">
        <rect x="-36" y="-4" width="16" height="7" rx="3" transform="rotate(-16)" />
        <rect x="-37" y="-3.5" width="16" height="7" rx="3" />
        <rect x="-36" y="-3" width="16" height="7" rx="3" transform="rotate(16)" />
      </g>

      {/* Unique crests / fuse / hair */}
      {type === 'bomb' ? (
        <g>
          <path d="M 0 -22 Q 4 -36 -4 -40" fill="none" stroke="#78350f" strokeWidth="4" />
          <circle cx="-4" cy="-41" r="6" fill="#f97316" />
          <circle cx="-4" cy="-41" r="3" fill="#fef08a" />
        </g>
      ) : type === 'chuck' ? (
        <g fill="#0f172a">
          <path d="M -8 -18 L -14 -34 L -3 -20 Z" />
          <path d="M -2 -20 L -4 -37 L 4 -19 Z" />
          <path d="M 4 -18 L 7 -32 L 9 -16 Z" />
        </g>
      ) : type === 'bubbles' ? (
        <g fill="#0f172a">
          <path d="M -5 -16 L -10 -31 L -1 -17 Z" />
          <path d="M 1 -17 L 2 -34 L 7 -16 Z" />
        </g>
      ) : type === 'stella' ? (
        <g fill="#ec4899" stroke="#0f172a" strokeWidth="2.2">
          <ellipse cx="-12" cy="-22" rx="4.5" ry="12" transform="rotate(-40 -12 -22)" />
          <ellipse cx="-4" cy="-27" rx="4.5" ry="12" transform="rotate(-18 -4 -27)" />
          <ellipse cx="4" cy="-24" rx="4" ry="10" transform="rotate(8 4 -24)" />
        </g>
      ) : type === 'silver' ? (
        <g fill="none" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round">
          <path d="M -4 -19 Q -14 -36 0 -38 Q 9 -38 4 -29" />
          <path d="M 2 -19 Q 8 -32 18 -30" />
        </g>
      ) : type === 'matilda' ? (
        <g fill="#f1f5f9" stroke="#0f172a" strokeWidth="2.2">
          <ellipse cx="-4" cy="-27" rx="5" ry="10" transform="rotate(-18 -4 -27)" />
          <ellipse cx="5" cy="-25" rx="4.5" ry="8.5" transform="rotate(15 5 -25)" />
        </g>
      ) : type === 'terence' ? (
        <g fill="#991b1b" stroke="#0f172a" strokeWidth="2.6">
          <ellipse cx="-5" cy="-31" rx="6" ry="11" transform="rotate(-24 -5 -31)" />
          <ellipse cx="6" cy="-29" rx="5.5" ry="10" transform="rotate(12 6 -29)" />
        </g>
      ) : (
        <g
          fill={
            type === 'blues'
              ? '#0ea5e9'
              : type === 'hal'
                ? '#16a34a'
                : '#ef4444'
          }
          stroke="#0f172a"
          strokeWidth="2.4"
        >
          <ellipse cx="-4" cy="-25" rx="5" ry="10" transform="rotate(-20 -4 -25)" />
          <ellipse cx="4" cy="-21" rx="4" ry="8" transform="rotate(14 4 -21)" />
        </g>
      )}

      {/* Body silhouette */}
      {type === 'chuck' ? (
        <path
          d="M 2 22 L -24 22 L -1 -25 L 25 22 Z"
          fill={`url(#${gradId})`}
          stroke="#0f172a"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
      ) : type === 'matilda' ? (
        <ellipse
          cx="0"
          cy="2"
          rx="20"
          ry="24"
          fill={`url(#${gradId})`}
          stroke="#0f172a"
          strokeWidth="3.2"
        />
      ) : (
        <circle
          cx="0"
          cy="0"
          r={type === 'terence' ? 28 : type === 'bomb' ? 25 : type === 'bubbles' || type === 'blues' ? 18 : 22}
          fill={`url(#${gradId})`}
          stroke="#0f172a"
          strokeWidth="3.2"
        />
      )}

      {/* Soft belly */}
      <ellipse
        cx="2"
        cy={type === 'terence' ? 16 : type === 'chuck' ? 16 : 12.5}
        rx={type === 'terence' ? 17 : type === 'chuck' ? 14 : type === 'bubbles' || type === 'blues' ? 10 : 13}
        ry={type === 'terence' ? 10 : type === 'chuck' ? 5 : 8}
        fill={
          type === 'bomb'
            ? '#475569'
            : type === 'blues'
              ? '#bae6fd'
              : type === 'chuck'
                ? '#fef9c3'
                : type === 'hal'
                  ? '#dcfce7'
                  : type === 'stella'
                    ? '#fce7f3'
                    : type === 'silver'
                      ? '#f1f5f9'
                      : type === 'terence'
                        ? '#d6b4b4'
                        : '#fdecc8'
        }
      />

      {/* Matilda rosy cheeks */}
      {type === 'matilda' && (
        <g fill="#f472b6" opacity="0.55">
          <circle cx="-8" cy="4" r="4" />
          <circle cx="13" cy="5" r="3.2" />
        </g>
      )}

      {/* Stella bright cheeks */}
      {type === 'stella' && (
        <g fill="#fbcfe8" opacity="0.72">
          <circle cx="-5" cy="5" r="3.8" />
        </g>
      )}

      {/* Eyes */}
      <g stroke="#0f172a" strokeWidth="2.1">
        <circle
          cx={type === 'chuck' ? -5 : type === 'blues' ? -2 : type === 'bubbles' ? -2 : 1}
          cy={type === 'chuck' ? 2 : -3}
          r={type === 'bubbles' || type === 'stella' ? 6.2 : 5.4}
          fill="#ffffff"
        />
        <circle
          cx={type === 'chuck' ? 7 : type === 'blues' ? 9 : type === 'bubbles' ? 9 : 13}
          cy={type === 'chuck' ? 2 : -3}
          r={type === 'bubbles' || type === 'stella' ? 6.2 : 5.4}
          fill="#ffffff"
        />
      </g>
      <circle
        cx={type === 'chuck' ? -3 : type === 'blues' ? 0 : type === 'bubbles' ? 0 : 3.2}
        cy={type === 'chuck' ? 2 : -2.6}
        r="2.3"
        fill="#0f172a"
      />
      <circle
        cx={type === 'chuck' ? 9 : type === 'blues' ? 11 : type === 'bubbles' ? 11 : 15.2}
        cy={type === 'chuck' ? 2 : -2.6}
        r="2.3"
        fill="#0f172a"
      />

      {/* Expressive brows */}
      {type === 'stella' || type === 'matilda' ? (
        <path
          d="M -6 -12 Q 1 -15 6 -11 M 8 -11 Q 14 -14 19 -11"
          fill="none"
          stroke="#475569"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      ) : (
        <path
          d={
            type === 'terence'
              ? 'M -8 -14 L 7 -6 L 22 -14'
              : type === 'chuck'
                ? 'M -12 -6 L 1 -1 L 14 -7'
                : 'M -5 -12 L 7 -7 L 19 -13'
          }
          fill="none"
          stroke={type === 'chuck' ? '#78350f' : '#0f172a'}
          strokeWidth={type === 'terence' ? 6 : 4.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Beak (Hal gets his signature long curved toucan beak!) */}
      {type === 'hal' ? (
        <path
          d="M 10 -1 Q 32 -4 39 10 Q 26 9 10 13 Z"
          fill="#facc15"
          stroke="#0f172a"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      ) : type === 'terence' ? (
        <path
          d="M 15 2 L 34 7 L 15 15 Z"
          fill="#ca8a04"
          stroke="#0f172a"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
      ) : type === 'silver' ? (
        <path
          d="M 13 0 L 29 5 L 13 11 Z"
          fill="#fbbf24"
          stroke="#0f172a"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d={
            type === 'chuck'
              ? 'M 6 6 L 29 10 L 6 17 Z'
              : type === 'blues' || type === 'bubbles'
                ? 'M 10 0 L 28 5 L 10 11 Z'
                : 'M 14 0 L 34 5 L 14 13 Z'
          }
          fill={type === 'bubbles' ? '#facc15' : '#f59e0b'}
          stroke="#0f172a"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

interface PigPortraitProps {
  type?: PigType;
  className?: string;
  title?: string;
}

export function PigPortrait({ type = 'scout', className = 'h-7 w-7', title }: PigPortraitProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `ff-pig-${type === 'king' ? 'king' : 'green'}-${uid}`;

  return (
    <svg
      viewBox="-36 -48 72 78"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <defs>
        {type === 'king' ? (
          <radialGradient id={gradId} cx="35%" cy="32%" r="70%">
            <stop offset="0%" stopColor="#86efac" />
            <stop offset="100%" stopColor="#22a34a" />
          </radialGradient>
        ) : (
          <radialGradient id={gradId} cx="35%" cy="32%" r="70%">
            <stop offset="0%" stopColor="#9be86a" />
            <stop offset="100%" stopColor="#4ea832" />
          </radialGradient>
        )}
      </defs>

      {/* Ears */}
      <circle cx="-13" cy="-18" r="6.8" fill="#6ad449" stroke="#14532d" strokeWidth="2.6" />
      <circle cx="13" cy="-18" r="6.8" fill="#6ad449" stroke="#14532d" strokeWidth="2.6" />

      {/* Body */}
      <circle
        cx="0"
        cy="0"
        r={type === 'king' ? 25 : 22}
        fill={`url(#${gradId})`}
        stroke="#14532d"
        strokeWidth="3"
      />

      {/* Guard helmet */}
      {type === 'guard' && (
        <g fill="#64748b" stroke="#1e293b" strokeWidth="2.6" strokeLinejoin="round">
          <path d="M -23 -3 A 23 23 0 0 1 23 -3 Z" />
          <path d="M -5 -24 L 0 -37 L 5 -24 Z" />
        </g>
      )}

      {/* King crown */}
      {type === 'king' && (
        <path
          d="M -14 -20 L -18 -40 L -6 -28 L 0 -44 L 6 -28 L 18 -40 L 14 -20 Z"
          fill="#facc15"
          stroke="#854d0e"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      )}

      {/* Eyes */}
      <circle cx="-8" cy="-3" r="5" fill="#ffffff" stroke="#14532d" strokeWidth="2.2" />
      <circle cx="4" cy="-3" r="5" fill="#ffffff" stroke="#14532d" strokeWidth="2.2" />
      <circle cx="-9.8" cy="-2.5" r="2.2" fill="#14532d" />
      <circle cx="2.2" cy="-2.5" r="2.2" fill="#14532d" />

      {/* Snout */}
      <ellipse
        cx="-3.5"
        cy="5.5"
        rx="10"
        ry="7"
        fill="#bef287"
        stroke="#166534"
        strokeWidth="2.2"
      />
      <ellipse cx="-6.5" cy="5.2" rx="1.9" ry="2.6" fill="#14532d" />
      <ellipse cx="-0.5" cy="5.2" rx="1.9" ry="2.6" fill="#14532d" />

      {/* King mustache */}
      {type === 'king' && (
        <g fill="#3f2e1f">
          <ellipse cx="-9" cy="14" rx="9" ry="3.8" transform="rotate(-12 -9 14)" />
          <ellipse cx="3" cy="14" rx="9" ry="3.8" transform="rotate(12 3 14)" />
        </g>
      )}
    </svg>
  );
}
