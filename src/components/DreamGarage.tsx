import { useEffect, useRef, useState } from 'react';
import {
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Gauge,
  KeyRound,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CAR_CATEGORIES,
  CAR_COLLECTION,
  type CarCategory,
  type CarItem,
} from '../lib/specialInterests';
import { audioEngine } from '../lib/audio';

interface DreamGarageProps {
  recipientName: string;
  selectedCarId: string | null;
  onSelectCar: (id: string) => void;
  onJumpToPair: () => void;
  onTriggerConfetti: (intensity: 'light' | 'medium') => void;
}

export function DreamGarage({
  recipientName,
  selectedCarId,
  onSelectCar,
  onJumpToPair,
  onTriggerConfetti,
}: DreamGarageProps) {
  const [category, setCategory] = useState<CarCategory>('All');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());
  const touchStartX = useRef<number | null>(null);

  const filtered =
    category === 'All'
      ? CAR_COLLECTION
      : CAR_COLLECTION.filter((c) => c.category === category);

  const selectedCar: CarItem | null =
    CAR_COLLECTION.find((c) => c.id === selectedCarId) ?? null;

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight') {
        setLightboxIdx((p) => (p === null ? null : (p + 1) % filtered.length));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIdx((p) =>
          p === null ? null : (p - 1 + filtered.length) % filtered.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, filtered.length]);

  const handlePickRide = (car: CarItem) => {
    const isNew = selectedCarId !== car.id;
    onSelectCar(car.id);
    if (isNew) {
      audioEngine.playSfx('sparkle');
      onTriggerConfetti('light');
    } else {
      audioEngine.playSfx('pop');
    }
  };

  const handleImgError = (id: string) => {
    setFailedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const activeLightboxCar =
    lightboxIdx !== null ? filtered[lightboxIdx] ?? null : null;

  return (
    <section
      id="dream-garage"
      aria-label="Her Dream Garage car collection"
      className="relative bg-[#0f0b14] text-alabaster py-20 sm:py-28 border-y border-gold-champagne/20 overflow-hidden"
    >
      {/* Subtle showroom ceiling light washes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/4 w-[480px] h-[280px] rounded-full bg-gold-champagne/8 blur-[110px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 right-1/4 w-[420px] h-[260px] rounded-full bg-rose-electric/8 blur-[120px]"
      />

      <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-alabaster/12">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-mono text-gold-champagne tracking-wider">
              <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Private Showroom · Curated for {recipientName}</span>
            </div>
            <h2
              className="font-serif font-light text-alabaster tracking-tight leading-[1.08]"
              style={{ fontSize: 'clamp(1.85rem, 3.8vw, 3.1rem)' }}
            >
              HER DREAM GARAGE – A LITTLE SOMETHING FOR THE CAR LOVER
            </h2>
            <p className="text-sm sm:text-base text-alabaster/72 max-w-2xl leading-relaxed">
              Supercars, grand tourers, statement SUVs, and timeless classics — handpicked for the girl who appreciates a great machine. Tap any car to inspect it up close, or hand yourself the keys below.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono text-xs text-gold-soft/85 tabular-nums">
              {filtered.length} {filtered.length === 1 ? 'model' : 'models'}
            </span>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Car collection categories"
          className="flex flex-wrap items-center gap-2 py-6"
        >
          {CAR_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setCategory(cat);
                  setLightboxIdx(null);
                  audioEngine.playSfx('pop');
                }}
                className={`min-h-[40px] px-4 py-2 text-xs font-mono tracking-wide rounded-sm border transition-all whitespace-nowrap ${
                  active
                    ? 'bg-gold-champagne text-plum-velvet border-gold-champagne font-semibold'
                    : 'bg-transparent text-alabaster/75 border-alabaster/15 hover:border-gold-champagne/60 hover:text-alabaster'
                }`}
              >
                {cat === 'All' ? 'All Rides' : cat}
              </button>
            );
          })}
        </div>

        {/* Interactive "Pick Your Dream Ride" Spotlight */}
        <div className="mb-10 bg-[#181220] border border-gold-champagne/30 rounded-sm p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
          {selectedCar ? (
            <>
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-sm overflow-hidden border border-gold-champagne/40 bg-[#0d0912] shrink-0">
                  {failedIds.has(selectedCar.id) ? (
                    <div className="w-full h-full flex items-center justify-center text-gold-champagne">
                      <Car className="w-6 h-6" />
                    </div>
                  ) : (
                    <img
                      src={selectedCar.imageUrl}
                      alt={`${selectedCar.make} ${selectedCar.model}`}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => handleImgError(selectedCar.id)}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-gold-soft tracking-wide">
                    <KeyRound className="w-3.5 h-3.5 text-gold-champagne" />
                    <span>Your Dream Ride · {selectedCar.make} {selectedCar.model}</span>
                  </div>
                  <p className="font-serif italic text-base sm:text-lg text-alabaster leading-snug card-reveal">
                    &ldquo;{selectedCar.verdictMessage}&rdquo;
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onJumpToPair}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2.5 text-xs font-medium bg-gold-champagne text-plum-velvet rounded-sm hover:bg-gold-soft transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Pair with a Teddy Bear</span>
              </button>
            </>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 font-mono text-xs text-gold-champagne">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Pick Your Dream Ride</span>
                </div>
                <p className="text-sm text-alabaster/78">
                  Tap <strong className="text-gold-soft font-medium">&ldquo;Pick This Ride&rdquo;</strong> on your favourite car below to claim the keys and unlock a cheeky verdict.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Showroom Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((car, idx) => {
            const isPicked = selectedCarId === car.id;
            const imgFailed = failedIds.has(car.id);
            return (
              <article
                key={car.id}
                className={`group relative flex flex-col bg-[#16101e] rounded-sm overflow-hidden border transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl ${
                  isPicked
                    ? 'border-gold-champagne ring-1 ring-gold-champagne/45'
                    : 'border-alabaster/12 hover:border-gold-champagne/55'
                }`}
              >
                {/* Photo Trigger */}
                <button
                  type="button"
                  onClick={() => {
                    setLightboxIdx(idx);
                    audioEngine.playSfx('pop');
                  }}
                  aria-label={`View larger photo of ${car.make} ${car.model}`}
                  className="relative aspect-[4/3] w-full overflow-hidden bg-[#0a070f] text-left block"
                >
                  {imgFailed ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-alabaster/60 p-4 text-center">
                      <Car className="w-9 h-9 text-gold-champagne/70" />
                      <span className="font-serif text-base text-alabaster">
                        {car.make} {car.model}
                      </span>
                      <span className="font-mono text-[10px]">
                        Preview unavailable offline
                      </span>
                    </div>
                  ) : (
                    <img
                      src={car.imageUrl}
                      alt={`${car.make} ${car.model} in ${car.finish} — ${car.angleNote}`}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => handleImgError(car.id)}
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#0f0b14]/85 via-transparent to-transparent opacity-80 group-hover:opacity-60 transition-opacity"
                  />
                  <span className="absolute top-3 left-3 font-mono text-[10px] tracking-wider uppercase px-2.5 py-1 bg-[#0f0b14]/80 border border-alabaster/15 text-gold-soft backdrop-blur-xs">
                    {car.category}
                  </span>
                </button>

                {/* Spec Strip & Action */}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1">
                    <div className="font-mono text-[11px] text-gold-champagne tracking-wide uppercase">
                      {car.make}
                    </div>
                    <h3 className="font-serif text-xl sm:text-2xl font-normal text-alabaster leading-tight">
                      {car.model}
                    </h3>
                    <p className="text-xs text-alabaster/62">
                      {car.finish} · {car.angleNote}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-alabaster/10 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handlePickRide(car)}
                      className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-medium rounded-sm transition-colors ${
                        isPicked
                          ? 'bg-gold-champagne text-plum-velvet font-semibold'
                          : 'bg-alabaster/10 text-alabaster hover:bg-gold-champagne hover:text-plum-velvet'
                      }`}
                    >
                      {isPicked ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>My Dream Ride</span>
                        </>
                      ) : (
                        <>
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Pick This Ride</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setLightboxIdx(idx)}
                      className="min-h-[38px] px-2 text-[11px] font-mono text-alabaster/65 hover:text-gold-soft underline underline-offset-4 transition-colors"
                    >
                      Full view
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <p className="mt-8 text-center font-mono text-[11px] text-alabaster/42">
          Photography sourced from Unsplash &amp; Pexels under free-use licenses.
        </p>
      </div>

      {/* Fullscreen Car Lightbox */}
      {activeLightboxCar && lightboxIdx !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activeLightboxCar.make} ${activeLightboxCar.model} fullscreen viewer`}
          className="fixed inset-0 z-50 bg-[#0b0710]/96 text-alabaster flex flex-col justify-between p-4 sm:p-8 backdrop-blur-sm"
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0].clientX;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const delta = e.changedTouches[0].clientX - touchStartX.current;
            if (delta > 50) {
              setLightboxIdx((lightboxIdx - 1 + filtered.length) % filtered.length);
            } else if (delta < -50) {
              setLightboxIdx((lightboxIdx + 1) % filtered.length);
            }
            touchStartX.current = null;
          }}
        >
          <div className="flex items-center justify-between gap-4 text-xs font-mono text-alabaster/75">
            <span>
              {lightboxIdx + 1} / {filtered.length} · {activeLightboxCar.category}
            </span>
            <button
              type="button"
              onClick={() => setLightboxIdx(null)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-2 hover:text-gold-soft transition-colors"
            >
              <span>Close</span>
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="relative flex-1 flex items-center justify-center my-4 min-h-0">
            <button
              type="button"
              aria-label="Previous car"
              onClick={() =>
                setLightboxIdx((lightboxIdx - 1 + filtered.length) % filtered.length)
              }
              className="absolute left-0 sm:left-2 z-10 w-11 h-11 rounded-full bg-[#150f1d]/85 border border-alabaster/20 hover:border-gold-champagne flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <img
              src={activeLightboxCar.imageUrl}
              alt={`${activeLightboxCar.make} ${activeLightboxCar.model}`}
              referrerPolicy="no-referrer"
              className="max-h-[68vh] max-w-[88%] sm:max-w-[80%] object-contain rounded-sm shadow-2xl"
            />

            <button
              type="button"
              aria-label="Next car"
              onClick={() => setLightboxIdx((lightboxIdx + 1) % filtered.length)}
              className="absolute right-0 sm:right-2 z-10 w-11 h-11 rounded-full bg-[#150f1d]/85 border border-alabaster/20 hover:border-gold-champagne flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 max-w-4xl w-full mx-auto pt-3 border-t border-alabaster/15">
            <div>
              <div className="font-mono text-[11px] text-gold-champagne uppercase">
                {activeLightboxCar.make} · {activeLightboxCar.finish}
              </div>
              <p className="font-serif text-xl sm:text-2xl text-alabaster">
                {activeLightboxCar.model}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handlePickRide(activeLightboxCar)}
              className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-xs font-semibold rounded-sm transition-colors ${
                selectedCarId === activeLightboxCar.id
                  ? 'bg-gold-champagne text-plum-velvet'
                  : 'bg-rose-electric text-alabaster hover:bg-gold-champagne hover:text-plum-velvet'
              }`}
            >
              {selectedCarId === activeLightboxCar.id ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Selected as Dream Ride</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4" />
                  <span>Pick This Ride</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
