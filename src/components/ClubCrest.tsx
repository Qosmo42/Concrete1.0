import React, { useEffect, useState } from 'react';
import { Team } from '../types/football';

interface ClubCrestProps {
  team: Team;
  size?: 'sm' | 'md' | 'lg';
}

export const ClubCrest: React.FC<ClubCrestProps> = ({ team, size = 'md' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [team.logoDataUrl]);

  const dimensions =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-14 h-14' : 'w-11 h-11';
  const fontSize = size === 'sm' ? 12 : size === 'lg' ? 14 : 13;

  if (team.logoDataUrl && !imgFailed) {
    return (
      <div
        className={`${dimensions} shrink-0 flex items-center justify-center overflow-hidden`}
      >
        <img
          src={team.logoDataUrl}
          alt={`Logo ${team.name}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  // Choose readable text color inside the lower band
  const textColor = isLightHex(team.primaryColor) ? '#0F172A' : '#FFFFFF';
  const clipId = `shield-${team.id}-${size}`;

  return (
    <svg
      viewBox="0 0 48 54"
      className={`${dimensions} shrink-0`}
      aria-label={`Écusson ${team.name}`}
      role="img"
    >
      <defs>
        <clipPath id={clipId}>
          <path d="M24 3 L43 9 V26 C43 38.5 34.8 46.8 24 51 C13.2 46.8 5 38.5 5 26 V9 Z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="48" height="54" fill={team.primaryColor} />
        <polygon points="0,0 48,0 48,18 0,28" fill={team.secondaryColor} opacity="0.22" />
        <rect x="0" y="13" width="48" height="4" fill={team.secondaryColor} opacity="0.9" />
      </g>
      <path
        d="M24 3 L43 9 V26 C43 38.5 34.8 46.8 24 51 C13.2 46.8 5 38.5 5 26 V9 Z"
        fill="none"
        stroke="#0F172A"
        strokeOpacity="0.18"
        strokeWidth="2"
      />
      <text
        x="24"
        y="34"
        textAnchor="middle"
        fill={textColor}
        fontFamily="Barlow Condensed, sans-serif"
        fontWeight="700"
        fontSize={fontSize}
        letterSpacing="0.04em"
      >
        {team.code.slice(0, 3)}
      </text>
    </svg>
  );
};

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.68;
}
