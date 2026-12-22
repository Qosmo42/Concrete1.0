import { ArrowUpRight, Check } from 'lucide-react';
import { EDITORIAL_ASSETS } from '../lib/assets';
import type { DestinationId } from '../lib/store';

export interface PassportStop {
  id: DestinationId;
  number: string;
  title: string;
  stamp: string;
  description: string;
}

export const PASSPORT_STOPS: PassportStop[] = [
  {
    id: 'memories',
    number: '01',
    title: 'The Memory Lane',
    stamp: 'ARCHIVE',
    description: 'An editorial photo vault where your real photographs take centre stage.',
  },
  {
    id: 'appreciation',
    number: '02',
    title: 'The Appreciation Room',
    stamp: 'NOTES',
    description: 'Seven unfolding notes celebrating what makes you uniquely special.',
  },
  {
    id: 'laugh-factory',
    number: '03',
    title: 'The Laugh Factory',
    stamp: 'ARCADE',
    description: 'Birthday trivia, the compliment machine, mood picker & wish generator.',
  },
  {
    id: 'secret-messages',
    number: '04',
    title: 'The Secret Messages',
    stamp: 'SEALED',
    description: 'Six "Open when…" envelopes tucked away for every kind of day.',
  },
  {
    id: 'surprise-vault',
    number: '05',
    title: 'The Surprise Vault',
    stamp: 'VAULT',
    description: 'An interactive velvet gift box holding a letter, blessing & hidden note.',
  },
  {
    id: 'finale',
    number: '06',
    title: 'The Grand Birthday Finale',
    stamp: 'WISH',
    description: 'Interactive birthday cake, candle wish ritual & a heartfelt final letter.',
  },
];

interface FriendshipPassportProps {
  recipientName: string;
  senderName: string;
  visited: DestinationId[];
  onVisit: (id: DestinationId) => void;
}

export function FriendshipPassport({
  recipientName,
  senderName,
  visited,
  onVisit,
}: FriendshipPassportProps) {
  const exploredCount = visited.length;
  const pct = Math.round((exploredCount / PASSPORT_STOPS.length) * 100);

  return (
    <section id="passport" className="relative bg-alabaster paper-grain py-16 sm:py-24 border-b border-parchment">
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        {/* Welcome banner quote */}
        <div className="max-w-3xl mb-14 space-y-4">
          <div className="text-xs font-mono text-plum-muted tracking-wide">
            Chapter 00 · The Friendship Passport
          </div>
          <h2
            className="font-serif font-light text-plum-ink leading-[1.08] tracking-tight"
            style={{ fontSize: 'clamp(2rem, 4vw, 3.35rem)' }}
          >
            Your exclusive passport to the {recipientName} experience
          </h2>
          <p className="text-base sm:text-lg text-plum-muted leading-relaxed max-w-2xl">
            {recipientName}, you are not just another person in my life. You are one of the people who make life more beautiful — and today, everything is about celebrating you. Explore in any order you like.
          </p>
        </div>

        {/* Open double-page passport booklet */}
        <div className="grid grid-cols-1 lg:grid-cols-12 border border-parchment bg-linen/70 overflow-hidden">
          {/* Left folio: Stationery cover visual & bearer metadata */}
          <div className="lg:col-span-5 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-parchment bg-[#faf5ef]">
            <div className="relative h-64 sm:h-72 lg:h-80 overflow-hidden bg-linen">
              <img
                src={EDITORIAL_ASSETS.passportStationery}
                alt="Textured cream cotton stationery with a champagne gold wax seal and soft lavender silk ribbons"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-plum-velvet/45 via-transparent to-transparent" aria-hidden="true" />
            </div>

            <div className="p-6 sm:p-8 space-y-6 flex-1 flex flex-col justify-between">
              <dl className="divide-y divide-parchment text-sm">
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <dt className="text-plum-muted font-mono text-xs">Holder</dt>
                  <dd className="font-serif text-lg text-plum-ink">{recipientName}</dd>
                </div>
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <dt className="text-plum-muted font-mono text-xs">Prepared by</dt>
                  <dd className="text-plum-ink font-medium">{senderName}</dd>
                </div>
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <dt className="text-plum-muted font-mono text-xs">Passport No.</dt>
                  <dd className="font-mono text-xs text-plum-ink tabular-nums">JE-2026-BDAY</dd>
                </div>
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <dt className="text-plum-muted font-mono text-xs">Validity</dt>
                  <dd className="text-plum-ink">Today & every chapter ahead</dd>
                </div>
              </dl>

              {/* Progress bar */}
              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between text-xs font-mono text-plum-muted">
                  <span>Journey progress</span>
                  <span className="tabular-nums text-plum-ink font-medium">
                    {exploredCount} of {PASSPORT_STOPS.length} stamped ({pct}%)
                  </span>
                </div>
                <div className="h-1.5 w-full bg-parchment overflow-hidden rounded-full">
                  <div
                    className="h-full bg-rose-electric transition-all duration-500 ease-out"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                {exploredCount === PASSPORT_STOPS.length && (
                  <p className="text-xs text-rose-electric font-medium pt-1">
                    Every destination stamped — thank you for exploring the whole journey.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Right folio: Six interactive stamped destination rows */}
          <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 bg-alabaster flex flex-col justify-between">
            <div className="flex items-center justify-between pb-4 border-b border-parchment mb-2">
              <span className="text-xs font-mono text-plum-muted">Destinations · Free sequence</span>
              <span className="text-xs text-plum-muted">Select any stop to jump straight in</span>
            </div>

            <div className="divide-y divide-parchment flex-1 flex flex-col justify-center">
              {PASSPORT_STOPS.map((stop) => {
                const isStamped = visited.includes(stop.id);
                return (
                  <button
                    key={stop.id}
                    type="button"
                    onClick={() => onVisit(stop.id)}
                    className="group w-full text-left py-5 flex items-start sm:items-center justify-between gap-4 hover:bg-linen/60 -mx-3 px-3 rounded-sm transition-colors duration-200"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <span className="font-mono text-xs tabular-nums text-plum-muted pt-1.5 shrink-0">
                        {stop.number}.
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <h3 className="font-serif text-xl sm:text-2xl font-normal text-plum-ink group-hover:text-rose-electric transition-colors">
                            {stop.title}
                          </h3>
                          {isStamped && (
                            <span className="inline-flex items-center gap-1 text-xs font-mono text-gold-champagne">
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              Stamped
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-plum-muted mt-1 leading-relaxed">
                          {stop.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 pt-1 sm:pt-0">
                      {isStamped && (
                        <span
                          className="hidden sm:inline-block border border-gold-champagne/70 text-gold-champagne font-mono text-[10px] tracking-widest px-2 py-0.5 rotate-[-6deg] stamp-pop"
                          aria-hidden="true"
                        >
                          {stop.stamp}
                        </span>
                      )}
                      <ArrowUpRight className="w-5 h-5 text-plum-muted group-hover:text-rose-electric group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Elegant editorial marquee ribbon */}
      <div className="mt-16 border-y border-parchment py-3.5 overflow-hidden select-none" aria-hidden="true">
        <div className="marquee-track text-sm font-serif italic text-plum-muted/80 gap-10">
          {Array.from({ length: 8 }).map((_, i) => (
            <span key={i} className="whitespace-nowrap px-4">
              celebrating {recipientName} · laughter & memories · sealed with appreciation · private birthday edition
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
