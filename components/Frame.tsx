"use client";

import Image from "next/image";
import { useState } from "react";

type FrameProps = {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  preload?: boolean;
  /** Zoom the image slightly when a parent with the `group` class is hovered */
  zoom?: boolean;
};

/**
 * Image wrapper with a warm, on-brand fallback if a remote image
 * ever fails to load — the layout never shows a broken icon.
 */
export default function Frame({
  src,
  alt,
  className = "",
  sizes = "100vw",
  preload = false,
  zoom = false,
}: FrameProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div className={`relative overflow-hidden bg-oat ${className}`}>
      {failed ? (
        <Fallback label={alt} />
      ) : (
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          preload={preload}
          onError={() => setFailed(true)}
          className={`object-cover transition-transform duration-[1600ms] ease-(--ease-soft) ${
            zoom ? "group-hover:scale-[1.05]" : ""
          }`}
        />
      )}
    </div>
  );
}

function Fallback({ label }: { label: string }) {
  return (
    <div
      role="img"
      aria-label={label}
      className="absolute inset-0 flex items-end bg-gradient-to-br from-linen via-oat to-clay-soft p-6"
    >
      <svg
        aria-hidden
        viewBox="0 0 200 260"
        className="absolute inset-0 m-auto h-3/4 w-3/4 text-clay/40"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.6"
      >
        <path d="M30 260V110a70 70 0 0 1 140 0v150" />
        <path d="M55 260V115a45 45 0 0 1 90 0v145" />
        <line x1="0" y1="230" x2="200" y2="230" />
      </svg>
      <span className="relative font-display text-lg italic text-bark/70">
        {label}
      </span>
    </div>
  );
}
