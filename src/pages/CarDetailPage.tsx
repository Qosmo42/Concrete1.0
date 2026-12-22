import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { SHOWROOM_EASE } from '../components/ui/motion.tsx';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  MessageCircle,
  X,
} from 'lucide-react';
import { CarCard } from '../components/CarCard.tsx';
import { EmiCalculator } from '../components/EmiCalculator.tsx';
import { Button, Skeleton } from '../components/ui/primitives.tsx';
import { VehicleImage } from '../components/VehicleImage.tsx';
import { SEED_CARS } from '../data/cars.ts';
import { Link, usePageMeta } from '../lib/router.tsx';
import {
  calculateEmi,
  formatCurrency,
  formatNumber,
  getWhatsAppHref,
} from '../lib/utils.ts';
import { useVehicleMedia } from '../lib/vehicle-media.tsx';
import type { Car } from '../types/index.ts';

interface CarDetailPageProps {
  carId: string;
}

export function CarDetailPage({ carId }: CarDetailPageProps) {
  const { allCars, getGalleryImages, getEffectiveStatus } = useVehicleMedia();
  const [car, setCar] = useState<Car | null>(() => allCars.find((c) => c.id === carId || c.slug === carId) ?? SEED_CARS.find((c) => c.id === carId || c.slug === carId) ?? null);
  const [similar, setSimilar] = useState<Car[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const gallery = car ? getGalleryImages(car) : [];
  const safeImageIdx = gallery.length > 0 ? Math.min(activeImageIdx, gallery.length - 1) : 0;

  usePageMeta(
    car
      ? `${car.year} ${car.make} ${car.model} – AutoVista Motors`
      : 'Vehicle Details – AutoVista Motors',
    car ? car.description : 'Inspect full specifications, gallery images, and EMI estimates.',
  );

  useEffect(() => {
    setActiveImageIdx(0);
    setLightboxOpen(false);
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      const found =
        allCars.find((c) => c.id === carId || c.slug === carId) ?? null;
      if (found) {
        setCar(found);
        setSimilar(
          allCars
            .filter(
              (item) =>
                item.id !== found.id &&
                (item.bodyType === found.bodyType || item.fuel === found.fuel),
            )
            .slice(0, 3),
        );
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/cars/${encodeURIComponent(carId)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Not found');
        const json = (await res.json()) as { car: Car; similar: Car[] };
        setCar(json.car);
        setSimilar(json.similar);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setCar(null);
        setSimilar([]);
      } finally {
        setLoading(false);
      }
    }

    load();
    return () => controller.abort();
  }, [carId, allCars]);

  useEffect(() => {
    if (gallery.length === 0) return;

    // Preload primary image via <link rel="preload"> for fastest first paint
    const headLink = document.createElement('link');
    headLink.rel = 'preload';
    headLink.as = 'image';
    headLink.href = gallery[0];
    document.head.appendChild(headLink);

    // Eagerly decode all remaining gallery images (max 6) so switching is instant
    const preloaded: HTMLImageElement[] = gallery.map((url) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      return img;
    });

    return () => {
      headLink.remove();
      preloaded.length = 0;
    };
  }, [gallery.join('|')]);

  useEffect(() => {
    if (!lightboxOpen || gallery.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowRight') {
        setActiveImageIdx((prev) => (prev + 1) % gallery.length);
      }
      if (e.key === 'ArrowLeft') {
        setActiveImageIdx((prev) => (prev - 1 + gallery.length) % gallery.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen, gallery.length]);

  if (loading && !car) {
    return (
      <div className="pt-28 pb-24 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <Skeleton className="h-6 w-36" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <Skeleton className="lg:col-span-7 aspect-[4/3] w-full" />
          <Skeleton className="lg:col-span-5 h-96 w-full" />
        </div>
      </div>
    );
  }

  if (!car) {
    return (
      <div className="pt-36 pb-28 mx-auto max-w-xl px-4 text-center space-y-5">
        <h1 className="font-display text-3xl font-bold text-white">Vehicle Not Found</h1>
        <p className="text-zinc-400">
          This listing may have been sold or removed from our showroom catalog.
        </p>
        <Link
          href="/cars"
          className="inline-flex items-center justify-center h-11 px-6 rounded-lg bg-[#E11D2E] hover:bg-[#C81726] text-sm font-medium text-white"
        >
          Back to Inventory
        </Link>
      </div>
    );
  }

  const quickEmi = calculateEmi(car.price, Math.round(car.price * 0.2), 6.49, 60);
  const specs = [
    { label: 'Year', value: String(car.year) },
    { label: 'Mileage', value: `${formatNumber(car.mileage)} mi` },
    { label: 'Body Type', value: car.bodyType },
    { label: 'Fuel Type', value: car.fuel },
    { label: 'Transmission', value: car.transmission },
    { label: 'Engine / Battery', value: car.engine },
    { label: 'Horsepower', value: `${car.horsepower} hp` },
    { label: '0–60 mph', value: car.acceleration },
    { label: 'Drivetrain', value: car.drivetrain },
    { label: 'Exterior Color', value: car.color },
    { label: 'Interior', value: car.interiorColor },
    { label: 'Seating', value: `${car.seats} Passengers` },
  ];

  const whatsappUrl = getWhatsAppHref(
    `Hi AutoVista Motors, I'm interested in the ${car.year} ${car.make} ${car.model} ${car.trim} listed at ${formatCurrency(car.price)}.`,
  );

  return (
    <div className="pt-26 pb-24 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <Link
        href="/cars"
        className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors mb-8"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Inventory
      </Link>

      {/* Top Split: Gallery Left + Sticky Purchase Module Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Gallery */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative group rounded-xl overflow-hidden border border-white/[0.08] bg-[#121218] aspect-[4/3]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={gallery[safeImageIdx] ?? `fallback-${car.id}`}
                initial={{ opacity: 0.4, scale: 1.02 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0.4 }}
                transition={{ duration: 0.22, ease: SHOWROOM_EASE }}
                className="w-full h-full"
                onClick={() => gallery.length > 0 && setLightboxOpen(true)}
              >
                <VehicleImage
                  src={gallery[safeImageIdx]}
                  car={car}
                  alt={`${car.year} ${car.make} ${car.model} photo ${safeImageIdx + 1}`}
                  loading="eager"
                  fetchPriority="high"
                  className={gallery.length > 0 ? 'w-full h-full cursor-zoom-in' : 'w-full h-full'}
                />
              </motion.div>
            </AnimatePresence>

            {gallery.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActiveImageIdx((prev) => (prev - 1 + gallery.length) % gallery.length)
                  }
                  aria-label="Previous photo"
                  className="absolute left-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-[#0B0B0F]/75 border border-white/15 backdrop-blur-md text-white flex items-center justify-center hover:bg-[#0B0B0F] hover:border-white/35 transition-all cursor-pointer opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveImageIdx((prev) => (prev + 1) % gallery.length)}
                  aria-label="Next photo"
                  className="absolute right-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-[#0B0B0F]/75 border border-white/15 backdrop-blur-md text-white flex items-center justify-center hover:bg-[#0B0B0F] hover:border-white/35 transition-all cursor-pointer opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
                <span className="absolute bottom-4 left-4 h-8 px-3 rounded-lg bg-[#0B0B0F]/80 border border-white/15 backdrop-blur-md text-xs font-medium text-white inline-flex items-center tabular-nums">
                  {safeImageIdx + 1} / {gallery.length}
                </span>
              </>
            )}

            {gallery.length > 0 && (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label="Open photo in fullscreen lightbox"
                className="absolute bottom-4 right-4 h-10 px-3.5 rounded-lg bg-[#0B0B0F]/80 border border-white/15 backdrop-blur-md text-xs font-medium text-white inline-flex items-center gap-2 hover:border-white/35 transition-colors cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                Expand
              </button>
            )}
          </div>

          {gallery.length > 1 && (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {gallery.map((img, idx) => (
                <button
                  key={`${img}-${idx}`}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  aria-label={`View image ${idx + 1}`}
                  className={`relative aspect-[4/3] rounded-lg overflow-hidden border transition-all cursor-pointer ${
                    safeImageIdx === idx
                      ? 'border-[#E11D2E] ring-1 ring-[#E11D2E] opacity-100'
                      : 'border-white/[0.08] opacity-65 hover:opacity-100'
                  }`}
                >
                  <VehicleImage
                    src={img}
                    car={car}
                    compact
                    loading="eager"
                    alt={`${car.make} ${car.model} thumbnail ${idx + 1}`}
                    className="w-full h-full"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Purchase Summary */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 glass-panel rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <p className="text-xs font-medium text-zinc-400">
              {car.year} · {car.make} · {getEffectiveStatus(car)}
            </p>
            <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              {car.model}
            </h1>
            <p className="text-base text-zinc-300 mt-1">{car.trim}</p>
          </div>

          <div className="pt-5 border-t border-white/[0.08] flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs text-zinc-400">Showroom Price</p>
              <p className="font-display text-3xl sm:text-4xl font-bold text-white tabular-nums mt-0.5">
                {formatCurrency(car.price)}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-zinc-400">Est. Monthly EMI</p>
              <p className="font-display text-xl font-semibold text-white tabular-nums mt-0.5">
                {formatCurrency(quickEmi.monthlyPayment)}
                <span className="text-xs font-normal text-zinc-400">/mo</span>
              </p>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-zinc-300">{car.description}</p>

          <div className="grid grid-cols-3 gap-2 sm:gap-3 py-4 border-y border-white/[0.08] text-center">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs text-zinc-400">Mileage</p>
              <p className="mt-0.5 text-xs sm:text-sm font-medium text-white tabular-nums truncate">
                {formatNumber(car.mileage)} mi
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-400">Powertrain</p>
              <p className="mt-0.5 text-sm font-medium text-white">{car.fuel}</p>
            </div>
            <div>
              <p className="text-xs text-zinc-400">Gearbox</p>
              <p className="mt-0.5 text-sm font-medium text-white">{car.transmission}</p>
            </div>
          </div>

          <div className="space-y-3">
            <Link
              href={`/test-drive?car=${encodeURIComponent(car.id)}`}
              className="inline-flex items-center justify-center w-full h-12 rounded-lg bg-[#E11D2E] hover:bg-[#C81726] text-sm font-medium text-white transition-colors shadow-[0_10px_28px_-8px_rgba(225,29,46,0.55)]"
            >
              Book Test Drive
            </Link>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 w-full h-12 rounded-lg border border-white/15 hover:border-white/35 bg-white/[0.03] text-sm font-medium text-white transition-colors"
            >
              <MessageCircle className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
              WhatsApp Us
            </a>
          </div>
          <p className="text-xs text-zinc-500 text-center">
            210-point certified · 7-day return guarantee · Complimentary local delivery
          </p>
        </div>
      </div>

      {/* Specs & Features */}
      <div className="mt-16 grid grid-cols-1 lg:grid-cols-12 gap-10 pt-14 border-t border-white/[0.06]">
        <section className="lg:col-span-7">
          <h2 className="font-display text-2xl font-bold text-white mb-6">Specifications</h2>
          <dl className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {specs.map((spec) => (
              <div
                key={spec.label}
                className="py-3.5 flex items-center justify-between gap-4 text-sm"
              >
                <dt className="text-zinc-400">{spec.label}</dt>
                <dd className="text-white font-medium text-right tabular-nums">{spec.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="lg:col-span-5">
          <h2 className="font-display text-2xl font-bold text-white mb-6">Included Features</h2>
          <ul className="space-y-3">
            {car.features.map((feature) => (
              <li
                key={feature}
                className="flex items-start gap-3 text-sm text-zinc-300 py-2 border-b border-white/[0.06]"
              >
                <Check className="h-4 w-4 text-[#E11D2E] mt-0.5 shrink-0" aria-hidden="true" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Tailored EMI Calculator */}
      <section className="mt-16 pt-14 border-t border-white/[0.06]">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mb-2">
          Tailored Payment Estimate
        </h2>
        <p className="text-sm text-zinc-400 mb-8">
          Pre-loaded with the {car.year} {car.make} {car.model} showroom price.
        </p>
        <EmiCalculator initialPrice={car.price} />
      </section>

      {/* Similar Cars */}
      {similar.length > 0 && (
        <section className="mt-16 pt-14 border-t border-white/[0.06]">
          <div className="flex items-end justify-between mb-8">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Similar Vehicles
            </h2>
            <Link href="/cars" className="text-sm text-zinc-400 hover:text-white transition-colors">
              View all inventory
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {similar.map((item) => (
              <CarCard key={item.id} car={item} />
            ))}
          </div>
        </section>
      )}

      {/* Fullscreen Lightbox */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Vehicle photo lightbox"
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close lightbox"
            className="absolute top-5 right-5 h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>

          <Button
            variant="ghost"
            size="icon"
            aria-label="Previous image"
            onClick={() =>
              setActiveImageIdx((prev) => (prev - 1 + gallery.length) % gallery.length)
            }
            className="absolute left-4 sm:left-8 bg-white/10 hover:bg-white/20 text-white rounded-full h-12 w-12"
          >
            <ChevronLeft className="h-5 w-5" />
          </Button>

          <div className="max-w-5xl w-full max-h-[82vh] flex flex-col items-center gap-4">
            <VehicleImage
              src={gallery[safeImageIdx]}
              car={car}
              alt={`${car.year} ${car.make} ${car.model} full view`}
              loading="eager"
              className="w-full max-h-[75vh] object-contain rounded-lg"
            />
            <p className="text-xs text-zinc-400 tabular-nums">
              {safeImageIdx + 1} / {gallery.length} — {car.year} {car.make} {car.model}
            </p>
          </div>

          <Button
            variant="ghost"
            size="icon"
            aria-label="Next image"
            onClick={() => setActiveImageIdx((prev) => (prev + 1) % gallery.length)}
            className="absolute right-4 sm:right-8 bg-white/10 hover:bg-white/20 text-white rounded-full h-12 w-12"
          >
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>
      )}
    </div>
  );
}
