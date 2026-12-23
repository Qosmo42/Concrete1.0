import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function CrescentLogo({
  theme = "light",
  locationsLabel,
}) {
  const primaryColor = theme === "light" ? "text-white" : "text-[#001C48]";
  const subColor = theme === "light" ? "text-white/75" : "text-[#001C48]/70";
  const accentStroke = theme === "light" ? "#18D2D8" : "#00337A";

  return (
    <Link
      href="/"
      className="inline-flex flex-col items-start group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00C2D1]"
      aria-label="Crescent & Co. Home"
    >
      <span className="inline-flex items-center gap-2.5">
        <svg
          width="26"
          height="26"
          viewBox="0 0 32 32"
          fill="none"
          aria-hidden="true"
          className="shrink-0 transition-transform duration-300 group-hover:scale-105"
        >
          <path
            d="M21.5 5.5A11.5 11.5 0 1 0 26.5 22a9.2 9.2 0 1 1-5-16.5Z"
            stroke={accentStroke}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="22.5" cy="11.5" r="1.75" fill={accentStroke} />
        </svg>
        <span
          className={`font-serif text-xl sm:text-2xl tracking-[0.22em] font-medium uppercase ${primaryColor}`}
        >
          Crescent <span className="italic font-normal tracking-normal">&amp;</span> Co.
        </span>
      </span>
      {locationsLabel ? (
        <span
          className={`mt-1 pl-9 text-[10px] tracking-[0.26em] uppercase font-medium ${subColor}`}
        >
          {locationsLabel}
        </span>
      ) : null}
    </Link>
  );
}

export function EditorialEyebrow({
  label,
  tone = "dark",
}) {
  return (
    <div className="inline-flex items-center gap-4">
      <span
        className={`font-serif italic text-lg sm:text-xl ${
          tone === "light" ? "text-white" : "text-[#001C48]"
        }`}
      >
        {label}
      </span>
      <span
        aria-hidden="true"
        className={`h-px w-14 sm:w-20 ${
          tone === "light" ? "bg-[#00C2D1]/70" : "bg-[#0077CC]/60"
        }`}
      />
    </div>
  );
}

export function CrescentButton({
  href,
  children,
  variant = "mint",
  className = "",
}) {
  const base =
    "inline-flex items-center justify-between gap-4 px-6 py-3.5 text-sm font-semibold tracking-wide transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00C2D1] group";

  const styles =
    variant === "mint"
      ? "bg-[#9AF4EE] text-[#001C48] hover:bg-[#7CEBE4]"
      : variant === "navy"
      ? "bg-[#001C48] text-white hover:bg-[#00337A]"
      : "border border-[#00C2D1] text-[#001C48] bg-white hover:bg-[#E8FDFC]";

  return (
    <Link href={href} className={`${base} ${styles} ${className}`}>
      <span>{children}</span>
      <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
    </Link>
  );
}

export function IsometricCubePattern({
  variant = "hero",
}) {
  if (variant === "footer") {
    return (
      <svg
        viewBox="0 0 420 140"
        fill="none"
        aria-hidden="true"
        className="w-full max-w-[420px] h-auto pointer-events-none select-none"
      >
        <defs>
          <linearGradient id="footerCubeGrad" x1="0" y1="0" x2="420" y2="140" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0055AA" />
            <stop offset="100%" stopColor="#00C2D1" />
          </linearGradient>
        </defs>
        <g stroke="url(#footerCubeGrad)" strokeWidth="1.2" opacity="0.85">
          {[0, 70, 140, 210, 280, 350].map((x) => (
            <g key={x} transform={`translate(${x}, 20)`}>
              <polygon points="35,0 70,20 70,60 35,80 0,60 0,20" />
              <line x1="35" y1="0" x2="35" y2="40" />
              <line x1="35" y1="40" x2="70" y2="20" />
              <line x1="35" y1="40" x2="0" y2="20" />
              <line x1="35" y1="40" x2="35" y2="80" />
            </g>
          ))}
          {[35, 105, 175, 245, 315].map((x) => (
            <g key={`b-${x}`} transform={`translate(${x}, 80)`}>
              <polygon points="35,0 70,20 70,60 35,80 0,60 0,20" />
              <line x1="35" y1="0" x2="35" y2="40" />
              <line x1="35" y1="40" x2="70" y2="20" />
              <line x1="35" y1="40" x2="0" y2="20" />
            </g>
          ))}
        </g>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 1440 160"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
      className="w-full h-24 sm:h-32 md:h-36 pointer-events-none select-none"
    >
      <defs>
        <linearGradient id="heroGeoGrad" x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#004C99" />
          <stop offset="50%" stopColor="#0080D5" />
          <stop offset="100%" stopColor="#00C2D1" />
        </linearGradient>
      </defs>
      <g stroke="url(#heroGeoGrad)" strokeWidth="1.35">
        {Array.from({ length: 13 }).map((_, idx) => {
          const x = idx * 120 - 40;
          return (
            <g key={idx} transform={`translate(${x}, 18)`}>
              <polygon points="60,0 120,35 90,88 30,88 0,35" />
              <polyline points="0,35 60,55 120,35" />
              <line x1="60" y1="0" x2="60" y2="55" />
              <line x1="60" y1="55" x2="30" y2="88" />
              <line x1="60" y1="55" x2="90" y2="88" />
              <polyline points="30,88 60,138 90,88" />
              <polyline points="90,88 150,88 120,138 60,138" />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

export function AngledGradientAccent() {
  return (
    <div
      aria-hidden="true"
      className="hidden sm:block absolute bottom-0 right-0 w-44 md:w-64 h-16 overflow-hidden pointer-events-none"
    >
      <svg viewBox="0 0 260 64" fill="none" className="w-full h-full">
        <defs>
          <linearGradient id="angledBarGrad" x1="0" y1="64" x2="260" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0070E0" />
            <stop offset="100%" stopColor="#00D2D3" />
          </linearGradient>
        </defs>
        <path d="M12 64 L50 8 H260 V19 H58 L25 64 Z" fill="url(#angledBarGrad)" />
      </svg>
    </div>
  );
}

export function DiamondPortraitFrame({
  imageUrl,
  alt,
  fallbackTitle,
  fallbackSubtitle,
}) {
  return (
    <div className="relative mx-auto w-64 h-64 sm:w-80 sm:h-80 flex items-center justify-center">
      {/* Rotated cyan-to-blue diamond stroke */}
      <div
        aria-hidden="true"
        className="absolute inset-6 sm:inset-7 rotate-45 p-[3px] bg-gradient-to-tr from-[#0055C4] via-[#0099DF] to-[#18D2D8]"
      >
        <div className="w-full h-full bg-[#00337A]" />
      </div>

      {imageUrl ? (
        <div className="relative z-10 w-52 h-60 sm:w-64 sm:h-72 overflow-hidden flex items-end justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt={alt}
            className="w-full h-full object-cover object-top drop-shadow-xl"
          />
        </div>
      ) : (
        <div className="relative z-10 w-48 h-48 sm:w-56 sm:h-56 bg-[#002359]/85 backdrop-blur-sm border border-[#18D2D8]/40 flex flex-col items-center justify-center text-center p-6 shadow-2xl">
          <svg
            width="40"
            height="40"
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
            className="mb-3"
          >
            <path
              d="M21.5 5.5A11.5 11.5 0 1 0 26.5 22a9.2 9.2 0 1 1-5-16.5Z"
              stroke="#18D2D8"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
          </svg>
          <p className="font-serif text-white text-lg leading-snug">{fallbackTitle}</p>
          <p className="mt-1.5 text-xs uppercase tracking-[0.18em] text-[#9AF4EE]">
            {fallbackSubtitle}
          </p>
        </div>
      )}
    </div>
  );
}
