import { memo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from '../lib/router.tsx';
import { calculateEmi, cn, formatCurrency, formatNumber } from '../lib/utils.ts';
import { useVehicleMedia } from '../lib/vehicle-media.tsx';
import type { Car } from '../types/index.ts';
import { VehicleImage } from './VehicleImage.tsx';

interface CarCardProps {
  car: Car;
  layout?: 'grid' | 'list';
}

export const CarCard = memo(function CarCard({ car, layout = 'grid' }: CarCardProps) {
  const { getPrimaryImage, getEffectiveStatus } = useVehicleMedia();
  const primarySrc = getPrimaryImage(car);
  const effectiveStatus = getEffectiveStatus(car);
  const estEmi = calculateEmi(car.price, Math.round(car.price * 0.2), 6.49, 60);

  if (layout === 'list') {
    return (
      <article className="group showroom-card glass-panel rounded-xl overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:border-white/25">
        <Link href={`/cars/${car.id}`} className="flex flex-col md:flex-row items-stretch">
          <div className="relative md:w-80 lg:w-96 shrink-0 aspect-[4/3] md:aspect-auto bg-[#0E0E14] overflow-hidden">
            <VehicleImage
              src={primarySrc}
              car={car}
              alt={`${car.year} ${car.make} ${car.model} ${car.trim}`}
              className="w-full h-full transition-transform duration-500 group-hover:scale-[1.03]"
            />
            {effectiveStatus !== 'Available' && (
              <span className="absolute top-3 left-3 text-xs font-medium px-2.5 py-1 rounded bg-[#0B0B0F]/85 text-white border border-white/15">
                {effectiveStatus}
              </span>
            )}
          </div>

          <div className="flex-1 p-6 flex flex-col justify-between gap-5">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-zinc-400">
                    {car.year} · {car.make} · {car.bodyType}
                  </p>
                  <h3 className="mt-1 font-display text-xl font-semibold text-white group-hover:text-zinc-100 transition-colors">
                    {car.model} <span className="text-zinc-400 font-normal">{car.trim}</span>
                  </h3>
                </div>
                <div className="text-left md:text-right">
                  <p className="font-display text-xl font-semibold text-white tabular-nums">
                    {formatCurrency(car.price)}
                  </p>
                  <p className="text-xs text-zinc-400 tabular-nums mt-0.5">
                    Est. {formatCurrency(estEmi.monthlyPayment)}/mo
                  </p>
                </div>
              </div>
              <p className="mt-3 text-sm text-zinc-400 line-clamp-2 max-w-2xl">
                {car.description}
              </p>
            </div>

            <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 tabular-nums">
                <span>{formatNumber(car.mileage)} mi</span>
                <span aria-hidden="true">·</span>
                <span>{car.fuel}</span>
                <span aria-hidden="true">·</span>
                <span>{car.transmission}</span>
                <span aria-hidden="true">·</span>
                <span>{car.horsepower} hp</span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-white group-hover:text-[#E11D2E] transition-colors">
                View Details
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
          </div>
        </Link>
      </article>
    );
  }

  return (
    <article className="group showroom-card glass-panel rounded-xl overflow-hidden flex flex-col h-full transition-all duration-300 hover:-translate-y-1 hover:border-white/25">
      <Link href={`/cars/${car.id}`} className="flex flex-col h-full">
        <div className="relative aspect-[4/3] w-full bg-[#0E0E14] overflow-hidden">
          <VehicleImage
            src={primarySrc}
            car={car}
            alt={`${car.year} ${car.make} ${car.model} ${car.trim}`}
            className="w-full h-full transition-transform duration-500 group-hover:scale-[1.04]"
          />
          {effectiveStatus !== 'Available' && (
            <span
              className={cn(
                'absolute top-3 left-3 text-xs font-medium px-2.5 py-1 rounded bg-[#0B0B0F]/85 border border-white/15',
                effectiveStatus === 'Reserved' ? 'text-amber-300' : 'text-zinc-300',
              )}
            >
              {effectiveStatus}
            </span>
          )}
        </div>

        <div className="p-5 flex-1 flex flex-col">
          <p className="text-xs font-medium text-zinc-400">
            {car.make} · {car.bodyType}
          </p>
          <h3 className="mt-1 font-display text-lg font-semibold text-white group-hover:text-zinc-100 transition-colors">
            {car.model} <span className="text-zinc-400 font-normal text-base">{car.trim}</span>
          </h3>

          <div className="mt-2.5 flex items-center gap-2 text-xs text-zinc-400 tabular-nums">
            <span>{car.year}</span>
            <span aria-hidden="true">·</span>
            <span>{car.fuel}</span>
            <span aria-hidden="true">·</span>
            <span>{car.transmission}</span>
          </div>

          <div className="mt-auto pt-5 flex items-end justify-between gap-3 border-t border-white/[0.08]">
            <div>
              <p className="font-display text-xl font-semibold text-white tabular-nums">
                {formatCurrency(car.price)}
              </p>
              <p className="text-xs text-zinc-400 tabular-nums mt-0.5">
                {formatCurrency(estEmi.monthlyPayment)}/mo est.
              </p>
            </div>
            <span className="inline-flex items-center justify-center h-9 w-9 rounded-lg border border-white/12 text-zinc-300 group-hover:border-[#E11D2E] group-hover:bg-[#E11D2E] group-hover:text-white transition-colors shrink-0">
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
});
