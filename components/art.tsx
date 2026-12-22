import { brand } from "@/lib/theme";

export { ProductArt } from "./pack";

export type TextureKind = "cream" | "drops" | "flower" | "citrus" | "leaf" | "moon" | "plate" | "comb" | "wallet";
export function Texture({ kind }: { kind: TextureKind }) {
  const b = brand;
  const turn = (n: number) => Array.from({ length: n }, (_, i) => (360 / n) * i);
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true" className="texture" preserveAspectRatio="xMidYMid slice">
      {kind === "cream" && <><rect width="200" height="200" fill={b.guava} /><path d="M18 126c-8-46 34-92 88-88 48 4 84 40 74 82-8 38-50 50-84 44-36-6-70-6-78-38z" fill="#FFF3EF" /><path d="M44 116c0-34 30-56 64-52 30 4 50 24 44 46-6 20-32 26-52 20-16-4-26-16-18-26 6-8 20-8 26 0" fill="none" stroke="#F3CFD0" strokeWidth="9" strokeLinecap="round" /><path d="M54 92c8-16 24-26 42-28" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" /></>}
      {kind === "drops" && <><rect width="200" height="200" fill={b.pistachio} />{[[60, 66, 30], [132, 54, 18], [118, 126, 40], [44, 142, 20], [172, 158, 14], [168, 92, 9]].map(([x, y, r]) => <g key={x}><circle cx={x + 3} cy={y + 5} r={r} fill={b.moss} opacity=".28" /><circle cx={x} cy={y} r={r} fill="#E9F0D2" /><ellipse cx={x - r * 0.3} cy={y - r * 0.38} rx={r * 0.32} ry={r * 0.18} fill="#fff" transform={`rotate(-30 ${x - r * 0.3} ${y - r * 0.38})`} /></g>)}</>}
      {kind === "flower" && <><rect width="200" height="200" fill={b.butter} />{turn(7).map((r) => <path key={r} d="M100 100C66 72 74 22 100 16c26 6 34 56 0 84z" fill={b.cherry} transform={`rotate(${r} 100 100)`} />)}{turn(7).map((r) => <path key={r} d="M100 92V44" stroke={b.guava} strokeWidth="2.5" strokeLinecap="round" transform={`rotate(${r} 100 100)`} />)}<circle cx="100" cy="100" r="15" fill={b.butter} /></>}
      {kind === "citrus" && <><rect width="200" height="200" fill={b.cherry} /><circle cx="100" cy="100" r="78" fill={b.butter} /><circle cx="100" cy="100" r="69" fill="#FFF8DC" />{turn(9).map((r) => <path key={r} d="M100 93 82 44q18-12 36 0z" fill="#F2C94F" stroke="#F2C94F" strokeWidth="5" strokeLinejoin="round" transform={`rotate(${r} 100 100)`} />)}</>}
      {kind === "leaf" && <><rect width="200" height="200" fill="#F9D3DA" />{[[70, 78, 0], [134, 96, 40], [88, 146, -30]].map(([x, y, r]) => <g key={x} transform={`translate(${x} ${y}) rotate(${r})`}><path d="M0 36C-44 34-48-14-22-30-10-38-2-30 0-22 2-30 10-38 22-30 48-14 44 34 0 36z" fill={b.moss} /><path d="M0 34V-16M0 20-24-8M0 20 24-8" stroke={b.pistachio} strokeWidth="2.5" strokeLinecap="round" /></g>)}</>}
      {kind === "moon" && <><rect width="200" height="200" fill={b.fig} /><path d="M126 34a70 70 0 1 0 38 98 58 58 0 0 1-38-98z" fill={b.butter} />{[[150, 60, 4], [172, 92, 2.5], [40, 40, 3], [30, 160, 2.5], [160, 170, 4]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill={b.milk} />)}</>}
      {kind === "plate" && <><rect width="200" height="200" fill={b.moss} /><circle cx="100" cy="100" r="76" fill={b.paper} /><circle cx="100" cy="100" r="56" fill="none" stroke="#EBD6D3" strokeWidth="3" /><path d="M62 108a38 38 0 0 1 74-12z" fill={b.pistachio} /><circle cx="88" cy="124" r="15" fill={b.cherry} /><circle cx="120" cy="120" r="18" fill={b.butter} /><circle cx="120" cy="120" r="7" fill="#F2B93F" /><path d="M74 84c10-12 26-10 30 0" stroke={b.moss} strokeWidth="3" fill="none" strokeLinecap="round" /></>}
      {kind === "comb" && <><rect width="200" height="200" fill="#F7BFC9" /><g transform="rotate(-18 100 100)"><rect x="30" y="64" width="140" height="28" rx="12" fill="#B5793F" /><path d="M40 70h116" stroke="#D39A5E" strokeWidth="4" strokeLinecap="round" />{Array.from({ length: 11 }, (_, i) => <rect key={i} x={36 + i * 12} y="88" width="6" height="52" rx="3" fill="#B5793F" />)}</g></>}
      {kind === "wallet" && <><rect width="200" height="200" fill={b.butter} /><rect x="30" y="62" width="136" height="92" rx="12" fill={b.cherry} /><path d="M30 84h136" stroke="#8E0C2C" strokeWidth="4" /><rect x="122" y="98" width="52" height="30" rx="15" fill={b.fig} /><circle cx="138" cy="113" r="6" fill={b.butter} /><path d="M52 62l14-24h74l10 24z" fill={b.pistachio} /></>}
    </svg>
  );
}

/** Dew, the friendly droplet for the children's theme. */
export function Dew({ mood = "happy" }: { mood?: "happy" | "sleepy" | "sunny" }) {
  return (
    <svg viewBox="0 0 200 220" className="dew" role="img" aria-label="Dew, a smiling water droplet">
      <g className="dew-body">
        <path d="M100 14c30 44 66 78 66 122a66 66 0 0 1-132 0c0-44 36-78 66-122z" fill={brand.guava} />
        <path d="M62 112c4-18 14-32 24-46" stroke="#FCD3DB" strokeWidth="9" strokeLinecap="round" fill="none" />
        <g className={mood === "sleepy" ? "" : "dew-eyes"} fill={brand.fig} stroke={brand.fig} strokeWidth="5" strokeLinecap="round">
          {mood === "sleepy" ? <><path d="M68 136q9 8 18 0M114 136q9 8 18 0" fill="none" /></> : <><circle cx="78" cy="136" r="5" /><circle cx="122" cy="136" r="5" /></>}
        </g>
        <path d="M86 152q14 14 28 0" stroke={brand.fig} strokeWidth="5" strokeLinecap="round" fill="none" />
        <circle cx="62" cy="152" r="9" fill={brand.cherry} opacity=".35" /><circle cx="138" cy="152" r="9" fill={brand.cherry} opacity=".35" />
        {mood === "sunny" && <path d="M58 84q42-26 84 0l14 8q-56-16-112 0z" fill={brand.butter} stroke={brand.fig} strokeWidth="3" />}
      </g>
    </svg>
  );
}
