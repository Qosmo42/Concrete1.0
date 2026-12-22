import { useState } from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { EDITORIAL_ASSETS } from '../lib/assets';
import type { FortuneCategory, FortuneMessage } from '../lib/expansions';
import { audioEngine } from '../lib/audio';

interface FortuneCookieProps {
  recipientName: string;
  messages: FortuneMessage[];
  cookiesCracked: number;
  onCrack: (messageId: string) => void;
  onBackToHub: () => void;
  onOpenPersonalize: () => void;
}

const CATEGORIES: ('All' | FortuneCategory)[] = [
  'All',
  'Energy & Vibe',
  'Dance Moves',
  'First Meeting',
  'Her Beauty',
  'Romance Dept.',
  'Friendship',
];

function CookieGraphic({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 120 90"
      className="w-24 h-20 sm:w-28 sm:h-24 mx-auto overflow-visible"
      aria-hidden="true"
    >
      {/* Left half */}
      <g className={open ? 'cookie-left-open' : ''}>
        <path
          d="M60 18 C36 12, 12 36, 16 62 C20 74, 46 76, 60 58 Z"
          fill="#e0a95b"
          stroke="#9e6d28"
          strokeWidth="2"
        />
        <path
          d="M54 24 C38 22, 22 40, 26 58"
          fill="none"
          stroke="#f6d59a"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
      {/* Right half */}
      <g className={open ? 'cookie-right-open' : ''}>
        <path
          d="M60 18 C84 12, 108 36, 104 62 C100 74, 74 76, 60 58 Z"
          fill="#d79b49"
          stroke="#9e6d28"
          strokeWidth="2"
        />
        <path
          d="M66 24 C82 22, 98 40, 94 58"
          fill="none"
          stroke="#f3cf8e"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
      {/* Tiny paper slip peeking when open */}
      {open && (
        <rect
          x="38"
          y="38"
          width="44"
          height="16"
          rx="1"
          fill="#fdfaf5"
          stroke="#d5c6b8"
          strokeWidth="1.5"
        />
      )}
    </svg>
  );
}

export function FortuneCookie({
  recipientName,
  messages,
  cookiesCracked,
  onCrack,
  onBackToHub,
  onOpenPersonalize,
}: FortuneCookieProps) {
  const [category, setCategory] = useState<'All' | FortuneCategory>('All');
  const [openCookieIdx, setOpenCookieIdx] = useState<number | null>(null);
  const [currentFortune, setCurrentFortune] = useState<FortuneMessage | null>(null);
  const [fortuneKey, setFortuneKey] = useState(0);

  const pool =
    category === 'All'
      ? messages
      : messages.filter((m) => m.category === category);

  const crackCookie = (idx: number) => {
    const source = pool.length > 0 ? pool : messages;
    const candidates =
      source.length > 1 && currentFortune
        ? source.filter((m) => m.id !== currentFortune.id)
        : source;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    setOpenCookieIdx(idx);
    setCurrentFortune(pick);
    setFortuneKey((k) => k + 1);
    onCrack(pick.id);
    audioEngine.playSfx('chime');
  };

  const resetTray = () => {
    setOpenCookieIdx(null);
    setCurrentFortune(null);
    audioEngine.playSfx('pop');
  };

  return (
    <section
      id="fortune-cookie"
      aria-label="Fortune Cookie experience"
      className="bg-[#f8f1e4] text-plum-ink py-20 sm:py-28 border-b border-parchment"
    >
      <div className="max-w-6xl mx-auto px-5 sm:px-8">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-10 text-xs font-mono">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-2 text-plum-muted hover:text-[#9b6c1d] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Experiences</span>
          </button>
          <div className="flex items-center gap-5">
            <span className="text-[#8a5d14] tabular-nums">
              Cookies opened: {cookiesCracked}
            </span>
            <button
              type="button"
              onClick={onOpenPersonalize}
              className="text-plum-ink underline underline-offset-4 hover:text-rose-electric transition-colors"
            >
              Edit fortunes
            </button>
          </div>
        </div>

        {/* Intro Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center mb-12">
          <div className="lg:col-span-7 space-y-4">
            <div className="text-xs font-mono text-[#8a5d14] tracking-wide">
              Experience 04 · The Fortune Cookie
            </div>
            <h2
              className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
              style={{ fontSize: 'clamp(2rem, 4vw, 3.2rem)' }}
            >
              Every cookie has a little surprise…
            </h2>
            <p className="text-base sm:text-lg text-plum-muted leading-relaxed max-w-xl">
              {recipientName}, pick a cookie for cheeky wisdom about your beauty, our friendship, and our unofficial Romance Department.
            </p>

            {/* Category filter tabs */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat);
                    audioEngine.playSfx('pop');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm border transition-colors whitespace-nowrap ${
                    category === cat
                      ? 'bg-plum-ink text-alabaster border-plum-ink'
                      : 'bg-alabaster/80 text-plum-muted border-parchment hover:text-plum-ink'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-sm border border-parchment shadow-md bg-linen">
              <img
                src={EDITORIAL_ASSETS.fortuneCookiesEditorial}
                alt="Golden handmade fortune cookies resting on a ceramic plate with blush linen"
                referrerPolicy="no-referrer"
                className="w-full aspect-[4/3] object-cover"
              />
            </div>
          </div>
        </div>

        {/* Unfolded fortune paper slip stage */}
        {currentFortune && (
          <div
            key={fortuneKey}
            className="mb-10 bg-[#fdfaf5] border border-gold-champagne/55 shadow-lg p-7 sm:p-10 text-center max-w-3xl mx-auto fortune-unfold space-y-4 rounded-xs"
          >
            <span className="font-mono text-[11px] text-[#9b6c1d] tracking-widest block">
              {currentFortune.category}
            </span>
            <p className="font-serif italic text-2xl sm:text-4xl font-light text-plum-ink leading-snug">
              &ldquo;{currentFortune.text}&rdquo;
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={resetTray}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Pick another cookie</span>
              </button>
            </div>
          </div>
        )}

        {/* Interactive Cookie Tray */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => {
            const isOpen = openCookieIdx === idx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => crackCookie(idx)}
                className={`group p-4 sm:p-5 rounded-sm border transition-all duration-300 flex flex-col items-center justify-center gap-2 ${
                  isOpen
                    ? 'bg-[#fdfaf5] border-gold-champagne shadow-md'
                    : 'bg-alabaster/75 border-parchment hover:border-gold-champagne hover:-translate-y-1 hover:shadow-md'
                }`}
              >
                <CookieGraphic open={isOpen} />
                <span className="font-mono text-[11px] text-plum-muted group-hover:text-plum-ink">
                  {isOpen ? 'Opened' : `Cookie 0${idx + 1}`}
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-6 text-center text-xs text-plum-muted/80">
          All fortunes are playful notes written just for smiles and celebration.
        </p>
      </div>
    </section>
  );
}
