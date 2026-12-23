import type { CSSProperties } from "react";

/**
 * The original event logo, untouched, with a highlight that travels only over its own shape.
 * Until the file is supplied a neutral ornament holds its place; the name is never redrawn or guessed.
 */
export default function EventLogo({ src, className = "", gather = false }: { src: string | null; className?: string; gather?: boolean }) {
  return (
    <div className={`logo ${className}`} data-gather={gather || undefined}>
      {src ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="සාජ්ජේ with වාද බයිලා" draggable={false} />
          <span className="logo-shine" style={{ "--mask": `url("${src}")` } as CSSProperties} aria-hidden />
        </>
      ) : (
        <Ornament />
      )}
    </div>
  );
}

function Ornament() {
  return (
    <svg viewBox="0 0 400 150" className="ornament" aria-hidden>
      <defs>
        <linearGradient id="orn" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#A85A16" /><stop offset=".35" stopColor="#FFE6BA" />
          <stop offset=".6" stopColor="#DDA438" /><stop offset="1" stopColor="#A85A16" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#orn)" strokeWidth="1.4" strokeLinecap="round">
        {[-1, 1].map((s) => (
          <g key={s} transform={`translate(200 75) scale(${s} 1)`}>
            <path d="M34 0C70-34 104-30 112-8c6 18-18 26-24 10-4-12 12-18 16-8M34 0c36 34 70 30 78 8M112 0h44" />
            <path d="M44 0c22-14 40-16 52-8M44 0c22 14 40 16 52 8" opacity=".6" />
            <circle cx="160" cy="0" r="2" fill="url(#orn)" />
          </g>
        ))}
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} transform={`translate(200 75) rotate(${i * 30})`} d="M0-12C7-22 7-32 0-44-7-32-7-22 0-12Z" opacity={i % 2 ? 0.55 : 1} />
        ))}
        <circle cx="200" cy="75" r="8" /><circle cx="200" cy="75" r="2.4" fill="url(#orn)" />
      </g>
    </svg>
  );
}
