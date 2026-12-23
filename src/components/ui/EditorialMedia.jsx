import React from "react";

export function EditorialMedia({
  src,
  alt,
  label = "Crescent & Co.",
  aspectClass = "aspect-[16/10]",
}) {
  if (src) {
    return (
      <div className={`relative w-full ${aspectClass} overflow-hidden bg-[#001C48]`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full ${aspectClass} overflow-hidden bg-gradient-to-br from-[#001C48] via-[#002B66] to-[#003E8C] flex flex-col justify-between p-6 text-white`}
      role="img"
      aria-label={alt}
    >
      <svg
        viewBox="0 0 320 200"
        fill="none"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
      >
        <g stroke="#18D2D8" strokeWidth="1">
          <polygon points="160,18 220,52 220,122 160,156 100,122 100,52" />
          <line x1="160" y1="18" x2="160" y2="87" />
          <line x1="160" y1="87" x2="220" y2="52" />
          <line x1="160" y1="87" x2="100" y2="52" />
          <line x1="160" y1="87" x2="160" y2="156" />
          <polygon points="270,40 315,66 315,118 270,144 225,118 225,66" />
          <polygon points="50,40 95,66 95,118 50,144 5,118 5,66" />
        </g>
      </svg>

      <div className="relative z-10 flex items-center justify-between">
        <span className="text-[10px] tracking-[0.24em] uppercase text-[#9AF4EE] font-semibold">
          {label}
        </span>
        <span className="w-6 h-px bg-[#18D2D8]/70" />
      </div>

      <div className="relative z-10 flex items-end justify-between">
        <span className="font-serif italic text-white/80 text-base">
          Crescent &amp; Co.
        </span>
        <span className="text-[10px] tracking-[0.2em] uppercase text-white/55">
          Legal Briefings
        </span>
      </div>
    </div>
  );
}
