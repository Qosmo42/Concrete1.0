/* Hand-drawn (vector) perfume bottle for the loader — no photo.
   `fill` (0–1) raises the liquid with the load counter; `pressed` dips the atomiser.
   NOZZLE is the spray mouth in viewBox units, so the mist can start exactly there. */

export const ART_VIEW = { w: 200, h: 260 };
export const NOZZLE = { x: 121, y: 21 };

export default function PerfumeArt({ fill, pressed, className }: { fill: number; pressed: boolean; className?: string }) {
  const top = 112, bottom = 226;
  const level = bottom - (bottom - top) * Math.max(0.06, Math.min(1, fill));
  return (
    <svg className={className} viewBox={`0 0 ${ART_VIEW.w} ${ART_VIEW.h}`} aria-hidden>
      <defs>
        <linearGradient id="pa-glass" x1="0" x2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".95" />
          <stop offset=".45" stopColor="#eef3ef" stopOpacity=".7" />
          <stop offset="1" stopColor="#d6e2da" stopOpacity=".9" />
        </linearGradient>
        <linearGradient id="pa-liquid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f0c36d" />
          <stop offset=".6" stopColor="#d99a3a" />
          <stop offset="1" stopColor="#b5701f" />
        </linearGradient>
        <linearGradient id="pa-gold" x1="0" x2="1">
          <stop offset="0" stopColor="#8a6a35" />
          <stop offset=".35" stopColor="#e3c98f" />
          <stop offset=".65" stopColor="#b08d57" />
          <stop offset="1" stopColor="#7d5f2e" />
        </linearGradient>
        <linearGradient id="pa-cap" x1="0" x2="1">
          <stop offset="0" stopColor="#143d35" />
          <stop offset=".45" stopColor="#2c7564" />
          <stop offset="1" stopColor="#123a32" />
        </linearGradient>
        <clipPath id="pa-inner">
          <path d="M50 104 H150 Q160 104 160 114 V222 Q160 232 150 232 H50 Q40 232 40 222 V114 Q40 104 50 104 Z" />
        </clipPath>
      </defs>

      {/* soft floor shadow */}
      <ellipse cx="100" cy="250" rx="70" ry="7" fill="#1d1b18" opacity=".12" />

      {/* atomiser: actuator + nozzle (dips when spraying) */}
      <g style={{ transform: pressed ? "translateY(4px)" : "none", transition: "transform .14s ease-in-out" }}>
        <rect x="84" y="12" width="32" height="18" rx="4" fill="url(#pa-gold)" />
        <circle cx={NOZZLE.x - 2} cy={NOZZLE.y} r="2.4" fill="#4a3a1f" />
      </g>
      {/* cap */}
      <rect x="78" y="30" width="44" height="38" rx="6" fill="url(#pa-cap)" />
      <rect x="84" y="34" width="5" height="30" rx="2.5" fill="#fff" opacity=".22" />
      {/* collar */}
      <rect x="82" y="68" width="36" height="14" rx="2" fill="url(#pa-gold)" />
      <rect x="90" y="82" width="20" height="14" fill="#cdbb95" opacity=".7" />

      {/* glass body */}
      <path d="M44 94 H156 Q172 94 172 110 V226 Q172 242 156 242 H44 Q28 242 28 226 V110 Q28 94 44 94 Z" fill="url(#pa-glass)" stroke="#1f5c4f" strokeOpacity=".18" strokeWidth="1.2" />
      {/* liquid, rises with the counter */}
      <g clipPath="url(#pa-inner)">
        <rect x="38" y={level} width="124" height={bottom + 12 - level} fill="url(#pa-liquid)" opacity=".92" style={{ transition: "y .3s linear, height .3s linear" }} />
        <path d={`M38 ${level} Q70 ${level - 4} 100 ${level} T162 ${level}`} fill="none" stroke="#fff2cf" strokeOpacity=".7" strokeWidth="1.5" />
      </g>
      {/* label */}
      <rect x="66" y="148" width="68" height="40" rx="2" fill="#faf7f2" opacity=".92" stroke="url(#pa-gold)" strokeWidth="1.4" />
      <text x="100" y="166" textAnchor="middle" fontSize="10" fontWeight="800" letterSpacing="2.6" fill="#1f5c4f" style={{ fontFamily: "var(--hd-sans), sans-serif" }}>HADANA</text>
      <text x="100" y="179" textAnchor="middle" fontSize="5.5" fontWeight="600" letterSpacing="1.6" fill="#7d5f2e" style={{ fontFamily: "var(--hd-sans), sans-serif" }}>EAU DE PARFUM</text>
      {/* glass highlights */}
      <rect x="38" y="104" width="7" height="124" rx="3.5" fill="#fff" opacity=".55" />
      <rect x="150" y="112" width="3" height="96" rx="1.5" fill="#fff" opacity=".35" />
    </svg>
  );
}
