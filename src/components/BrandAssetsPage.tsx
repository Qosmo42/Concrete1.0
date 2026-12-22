import React, { useState } from 'react';
import { ArrowLeft, Download, Eye, EyeOff } from 'lucide-react';
import {
  buildFaviconSvg,
  downloadSvgAsPng,
  downloadSvgFile,
  FAVICON_SQUARE_SVG,
  FAVICON_SVG,
  OG_IMAGE_SVG,
} from '../brand/assets';
import { BrandMark } from './BrandMark';

const ICON_EXPORTS = [
  { label: 'favicon-16x16.png', size: 16, rounded: true },
  { label: 'favicon-32x32.png', size: 32, rounded: true },
  { label: 'apple-touch-icon.png', size: 180, rounded: false },
  { label: 'icon-192.png', size: 192, rounded: false },
  { label: 'icon-512.png', size: 512, rounded: false },
] as const;

const PREVIEW_SIZES = [16, 32, 64, 180] as const;

export const BrandAssetsPage: React.FC = () => {
  const [showSafeZone, setShowSafeZone] = useState(false);

  return (
    <div className="min-h-screen w-full overflow-y-auto bg-[#FAF6EE] px-4 py-8 text-[#171A21] sm:px-8">
      <div className="mx-auto max-w-5xl pb-12">
        {/* Header with new car-racing emblem lockup */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#171A21]/12 pb-6">
          <div className="flex items-center gap-3.5">
            <BrandMark variant="badge" size={48} className="h-12 w-12 shrink-0" />
            <div>
              <p className="text-xs font-bold tracking-[0.18em] text-[#5A6170] uppercase">
                Die-Cast Studio Grand Prix · Brand Suite
              </p>
              <div className="mt-0.5 flex items-center gap-2">
                <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#171A21] sm:text-3xl">
                  APEX DROP
                </h1>
                <span className="rounded-full bg-[#E6392E] px-2 py-0.5 font-display text-xs font-extrabold leading-none text-[#FAF6EE]">
                  3D
                </span>
                <span className="font-display text-lg font-bold text-[#5A6170]">Brand Assets</span>
              </div>
            </div>
          </div>
          <a
            href="/"
            className="enamel-cta inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Play Game
          </a>
        </div>

        {/* Open Graph 1200x630 Card */}
        <section className="mt-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold">Open Graph Social Card</h2>
              <p className="text-xs text-[#5A6170]">
                1200 × 630 · Central 1080 × 510 safe zone · Clean editorial layout (no pill badge)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSafeZone((v) => !v)}
                className="ceramic-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#ECE5D6] px-3.5 py-2 text-xs font-bold text-[#171A21]"
              >
                {showSafeZone ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                Safe Zone
              </button>
              <button
                type="button"
                onClick={() => downloadSvgFile(OG_IMAGE_SVG, 'og-image.svg')}
                className="ceramic-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#FAF6EE] px-3.5 py-2 text-xs font-bold text-[#171A21]"
              >
                <Download className="h-3.5 w-3.5" />
                og-image.svg
              </button>
              <button
                type="button"
                onClick={() => downloadSvgAsPng(OG_IMAGE_SVG, 1200, 630, 'og-image.png')}
                className="enamel-cta inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
              >
                <Download className="h-3.5 w-3.5" />
                og-image.png
              </button>
            </div>
          </div>

          <div className="ceramic-card relative overflow-hidden rounded-3xl p-2">
            <div className="relative aspect-[1200/630] w-full overflow-hidden rounded-2xl bg-[#ECE5D6]">
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(OG_IMAGE_SVG)}`}
                alt="APEX DROP 3D 1200x630 Open Graph preview"
                className="h-full w-full object-cover"
              />
              {showSafeZone && (
                <div
                  className="pointer-events-none absolute border-2 border-dashed border-[#1E4ED8]"
                  style={{
                    left: '5%',
                    right: '5%',
                    top: '9.52%',
                    bottom: '9.52%',
                  }}
                />
              )}
            </div>
          </div>

          {/* 320px social-feed thumbnail legibility strip */}
          <div className="mt-4 flex flex-wrap items-center gap-4 rounded-2xl border border-[#171A21]/10 bg-white/75 p-4">
            <div className="w-[320px] max-w-full overflow-hidden rounded-xl border border-[#171A21]/12 bg-[#ECE5D6] shadow-xs">
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(OG_IMAGE_SVG)}`}
                width={320}
                height={168}
                alt="APEX DROP 3D 320px social thumbnail preview"
                className="block h-auto w-full"
              />
            </div>
            <div className="min-w-[200px] flex-1">
              <p className="font-mono-tab text-[11px] font-bold tracking-[0.12em] text-[#5A6170] uppercase">
                320px Feed Thumbnail Check
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#171A21]/80">
                Verifies wordmark hierarchy, 3D enamel stamp contrast, and left-to-right gutter spacing at compact chat/social preview size.
              </p>
            </div>
          </div>
        </section>

        {/* Favicon Scale Comparison: Light Tab vs Dark Tab (16, 32, 64, 180) */}
        <section className="mt-10 grid gap-6 lg:grid-cols-2">
          <div className="ceramic-card rounded-3xl p-6">
            <h2 className="font-display text-lg font-bold">Light Browser Tab Strip</h2>
            <p className="mt-0.5 text-xs text-[#5A6170]">
              Side-by-side scale check at 16px, 32px, 64px, and 180px.
            </p>
            <div className="mt-4 flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[#171A21]/10 bg-white px-5 py-5">
              {PREVIEW_SIZES.map((sz) => (
                <div key={`light-${sz}`} className="flex flex-col items-center gap-1.5">
                  <img
                    src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(
                      buildFaviconSvg({ rounded: sz !== 180, size: sz })
                    )}`}
                    width={sz === 180 ? 96 : sz}
                    height={sz === 180 ? 96 : sz}
                    alt={`Light favicon ${sz}px`}
                    className={sz === 180 ? 'shadow-sm' : ''}
                  />
                  <span className="font-mono-tab text-[10px] font-bold text-[#5A6170]">{sz}px</span>
                </div>
              ))}
            </div>
          </div>

          <div className="ceramic-card rounded-3xl p-6">
            <h2 className="font-display text-lg font-bold">Dark Browser Tab Strip</h2>
            <p className="mt-0.5 text-xs text-[#5A6170]">
              Same master geometry verified against Deep Graphite dark chrome.
            </p>
            <div className="mt-4 flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-[#171A21] px-5 py-5">
              {PREVIEW_SIZES.map((sz) => (
                <div key={`dark-${sz}`} className="flex flex-col items-center gap-1.5">
                  <img
                    src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(
                      buildFaviconSvg({ rounded: sz !== 180, size: sz })
                    )}`}
                    width={sz === 180 ? 96 : sz}
                    height={sz === 180 ? 96 : sz}
                    alt={`Dark favicon ${sz}px`}
                    className={sz === 180 ? 'shadow-sm' : ''}
                  />
                  <span className="font-mono-tab text-[10px] font-bold text-[#FAF6EE]/70">
                    {sz}px
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Variants & One-Click PNG/SVG Exports */}
        <section className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="ceramic-card rounded-3xl p-6">
            <h2 className="font-display text-lg font-bold">BrandMark Variants</h2>
            <p className="mt-0.5 text-xs text-[#5A6170]">
              Driven by src/brand/logo.ts and src/components/BrandMark.tsx.
            </p>
            <div className="mt-4 flex items-center justify-around rounded-2xl border border-[#171A21]/10 bg-[#ECE5D6]/60 px-4 py-5">
              <div className="flex flex-col items-center gap-2">
                <BrandMark variant="badge" size={56} />
                <span className="font-mono-tab text-[10px] font-bold text-[#5A6170]">badge</span>
              </div>
              <div className="flex flex-col items-center gap-2">
                <BrandMark variant="inline" size={56} />
                <span className="font-mono-tab text-[10px] font-bold text-[#5A6170]">inline</span>
              </div>
              <div className="flex flex-col items-center gap-2">
                <BrandMark variant="monochrome" size={56} monoColor="#171A21" />
                <span className="font-mono-tab text-[10px] font-bold text-[#5A6170]">
                  monochrome
                </span>
              </div>
            </div>
          </div>

          <div className="ceramic-card rounded-3xl p-6">
            <h2 className="font-display text-lg font-bold">Full-Bleed App Icons &amp; Exports</h2>
            <p className="mt-0.5 text-xs text-[#5A6170]">
              Apple Touch (180×180) and PWA icons use full-bleed #E6392E square backgrounds.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(FAVICON_SQUARE_SVG)}`}
                width={64}
                height={64}
                alt="Full-bleed square app icon"
                className="shrink-0 shadow-sm"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => downloadSvgFile(FAVICON_SVG, 'favicon.svg')}
                  className="ceramic-btn cursor-pointer rounded-full bg-[#ECE5D6] px-3 py-1.5 text-xs font-bold"
                >
                  favicon.svg
                </button>
                {ICON_EXPORTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() =>
                      downloadSvgAsPng(
                        item.rounded ? FAVICON_SVG : FAVICON_SQUARE_SVG,
                        item.size,
                        item.size,
                        item.label
                      )
                    }
                    className="ceramic-btn cursor-pointer rounded-full bg-[#FAF6EE] px-3 py-1.5 text-xs font-bold"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
