import { useEffect, useState } from 'react';
import { ArrowLeft, CalendarClock, Eye, Lock } from 'lucide-react';
import { EDITORIAL_ASSETS } from '../lib/assets';
import type { StoredPhoto } from '../lib/imageDb';
import { audioEngine } from '../lib/audio';

type CapsuleSection = 'today' | 'memories' | 'wishes' | 'promises' | 'future';

interface TimeCapsuleProps {
  recipientName: string;
  senderName: string;
  todayMessage: string;
  wishes: string[];
  promises: string;
  futureLetter: string;
  unlockDate: string; // YYYY-MM-DD
  photos: StoredPhoto[];
  onBackToHub: () => void;
  onOpenPersonalize: () => void;
  onJumpToMemories: () => void;
}

function computeCountdown(targetIso: string) {
  const targetMs = new Date(`${targetIso}T00:00:00`).getTime();
  const now = Date.now();
  const diff = targetMs - now;
  if (Number.isNaN(targetMs) || diff <= 0) {
    return { unlocked: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const seconds = Math.floor((diff / 1000) % 60);
  return { unlocked: false, days, hours, minutes, seconds };
}

export function TimeCapsule({
  recipientName,
  senderName,
  todayMessage,
  wishes,
  promises,
  futureLetter,
  unlockDate,
  photos,
  onBackToHub,
  onOpenPersonalize,
  onJumpToMemories,
}: TimeCapsuleProps) {
  const [section, setSection] = useState<CapsuleSection>('today');
  const [countdown, setCountdown] = useState(() => computeCountdown(unlockDate));
  const [senderPreview, setSenderPreview] = useState(false);

  useEffect(() => {
    setCountdown(computeCountdown(unlockDate));
    const timer = window.setInterval(() => {
      setCountdown(computeCountdown(unlockDate));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [unlockDate]);

  const showFutureContent = countdown.unlocked || senderPreview;

  return (
    <section
      id="time-capsule"
      aria-label="Friendship Time Capsule"
      className="bg-[#f1ecf7] text-plum-ink py-20 sm:py-28 border-b border-parchment"
    >
      <div className="max-w-6xl mx-auto px-5 sm:px-8">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-10 text-xs font-mono">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-2 text-plum-muted hover:text-plum-deep transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Experiences</span>
          </button>
          <button
            type="button"
            onClick={onOpenPersonalize}
            className="text-plum-ink underline underline-offset-4 hover:text-rose-electric transition-colors"
          >
            Edit capsule & unlock date
          </button>
        </div>

        {/* Stationery Opening Header */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center mb-12">
          <div className="lg:col-span-7 space-y-4">
            <div className="text-xs font-mono text-plum-deep tracking-wide">
              Experience 05 · Friendship Time Capsule
            </div>
            <h2
              className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
              style={{ fontSize: 'clamp(2rem, 4vw, 3.2rem)' }}
            >
              Dear {recipientName}, a little something for the future…
            </h2>
            <p className="text-base sm:text-lg text-plum-muted leading-relaxed max-w-xl">
              Some things are worth keeping, some memories are worth revisiting, and some friendships deserve to be celebrated for years to come.
            </p>
          </div>
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-sm border border-parchment shadow-md bg-alabaster p-2.5">
              <img
                src={EDITORIAL_ASSETS.passportStationery}
                alt="Hand-pressed cream cotton stationery with a champagne gold wax seal and lavender silk ribbon"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full aspect-[4/3] object-cover"
              />
            </div>
          </div>
        </div>

        {/* Capsule Tab Navigation */}
        <div
          role="tablist"
          aria-label="Time capsule sections"
          className="flex flex-wrap items-center gap-1 p-1.5 bg-alabaster border border-parchment rounded-sm mb-8 w-full sm:w-fit"
        >
          {(
            [
              { id: 'today', label: 'A. Message for Today' },
              { id: 'memories', label: 'B. Treasured Memories' },
              { id: 'wishes', label: 'C. Wishes Ahead' },
              { id: 'promises', label: 'D. Promises' },
              { id: 'future', label: 'E. Letter to the Future' },
            ] as { id: CapsuleSection; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={section === t.id}
              onClick={() => {
                setSection(t.id);
                audioEngine.playSfx('pop');
              }}
              className={`min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                section === t.id
                  ? 'bg-plum-deep text-alabaster'
                  : 'text-plum-muted hover:text-plum-ink hover:bg-linen'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Active Stationery Sheet */}
        <div className="bg-[#fdfaf5] border border-parchment shadow-md p-7 sm:p-12 rounded-sm min-h-[340px] flex flex-col justify-between card-reveal">
          {section === 'today' && (
            <div className="space-y-5 max-w-3xl">
              <div className="font-mono text-xs text-gold-champagne">
                Postmark · Today
              </div>
              <h3 className="font-serif text-3xl font-normal text-plum-ink">
                A Message for Today
              </h3>
              <p className="font-serif text-xl leading-[1.78] text-plum-ink/90 whitespace-pre-line">
                {todayMessage}
              </p>
              <p className="font-serif italic text-base text-plum-muted pt-3">
                — {senderName}
              </p>
            </div>
          )}

          {section === 'memories' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="font-mono text-xs text-gold-champagne mb-1">
                    Archival Prints
                  </div>
                  <h3 className="font-serif text-3xl font-normal text-plum-ink">
                    Memories We Will Always Treasure
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onJumpToMemories}
                  className="text-xs font-medium text-plum-ink underline underline-offset-4 hover:text-rose-electric"
                >
                  Open Memory Vault
                </button>
              </div>
              {photos.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {photos.slice(0, 8).map((p, idx) => (
                    <figure key={p.id} className="bg-alabaster p-2 pb-3 border border-parchment">
                      <img
                        src={p.dataUrl}
                        alt={p.caption || `Memory ${idx + 1}`}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full aspect-square object-cover object-top"
                      />
                      <figcaption className="font-serif text-xs text-plum-ink mt-2 truncate">
                        {p.caption || `Frame ${idx + 1}`}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              ) : (
                <p className="text-base text-plum-muted leading-relaxed max-w-xl">
                  No photographs have been added yet. Upload your real photos inside the Memory Vault or Photo Booth and they will automatically appear preserved inside this time capsule.
                </p>
              )}
            </div>
          )}

          {section === 'wishes' && (
            <div className="space-y-6 max-w-3xl">
              <div className="font-mono text-xs text-gold-champagne">
                For Your Next Chapter
              </div>
              <h3 className="font-serif text-3xl font-normal text-plum-ink">
                Wishes for Your Future
              </h3>
              <ol className="divide-y divide-parchment border-y border-parchment">
                {wishes.map((w, idx) => (
                  <li key={idx} className="py-4 flex items-start gap-4">
                    <span className="font-mono text-xs text-gold-champagne pt-1.5 tabular-nums">
                      0{idx + 1}
                    </span>
                    <span className="font-serif text-lg sm:text-xl text-plum-ink/90 leading-relaxed">
                      {w}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {section === 'promises' && (
            <div className="space-y-5 max-w-3xl">
              <div className="font-mono text-xs text-gold-champagne">
                Still Ahead
              </div>
              <h3 className="font-serif text-3xl font-normal text-plum-ink">
                Promises of More Memories
              </h3>
              <p className="font-serif italic text-2xl leading-[1.7] text-plum-ink/90 whitespace-pre-line">
                &ldquo;{promises}&rdquo;
              </p>
            </div>
          )}

          {section === 'future' && (
            <div className="space-y-6 max-w-3xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-2 font-mono text-xs text-plum-deep">
                  <CalendarClock className="w-4 h-4 text-gold-champagne" />
                  <span>Scheduled date: {unlockDate}</span>
                </div>
                {!countdown.unlocked && (
                  <button
                    type="button"
                    onClick={() => setSenderPreview((p) => !p)}
                    className="inline-flex items-center gap-1.5 text-xs font-mono text-plum-muted hover:text-plum-ink underline underline-offset-4"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{senderPreview ? 'Hide preview' : 'Preview letter now'}</span>
                  </button>
                )}
              </div>

              {!countdown.unlocked && (
                <div className="bg-linen/80 border border-parchment p-5 rounded-sm space-y-3">
                  <div className="flex items-center gap-2 text-xs font-mono text-plum-muted">
                    <Lock className="w-3.5 h-3.5 text-gold-champagne" />
                    <span>Countdown until {unlockDate}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-3 text-center">
                    {[
                      { label: 'Days', val: countdown.days },
                      { label: 'Hours', val: countdown.hours },
                      { label: 'Minutes', val: countdown.minutes },
                      { label: 'Seconds', val: countdown.seconds },
                    ].map((unit) => (
                      <div key={unit.label} className="bg-alabaster border border-parchment py-3 rounded-sm">
                        <div className="font-mono text-2xl sm:text-3xl text-plum-ink tabular-nums">
                          {String(unit.val).padStart(2, '0')}
                        </div>
                        <div className="text-[11px] text-plum-muted mt-0.5">{unit.label}</div>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-plum-muted leading-relaxed">
                    Note: This countdown uses your device&apos;s clock because the site runs without a backend server. It is a thoughtful keepsake reveal rather than a cryptographically locked message.
                  </p>
                </div>
              )}

              {showFutureContent ? (
                <div className="space-y-4 pt-2 card-reveal">
                  <h3 className="font-serif text-3xl font-normal text-plum-ink">
                    A Letter to the Future
                  </h3>
                  <p className="font-serif text-lg sm:text-xl leading-[1.8] text-plum-ink/90 whitespace-pre-line">
                    {futureLetter}
                  </p>
                </div>
              ) : (
                <p className="font-serif italic text-lg text-plum-muted">
                  Sealed gently until {unlockDate}. Check back on that day — or change the date inside Personalize Studio.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
