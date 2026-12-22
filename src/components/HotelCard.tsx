import Image from "next/image";
import Link from "next/link";
import { MapPin, Star } from "lucide-react";
import type { Hotel } from "@/types/hotel";
import { formatPrice } from "@/lib/format";

type HotelCardProps = {
  hotel: Hotel;
};

export default function HotelCard({ hotel }: HotelCardProps) {
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200 transition hover:-translate-y-1 hover:shadow-lg">
      <div className="relative h-52 w-full">
        <Image
          src={hotel.images[0]}
          alt={hotel.name}
          fill
          sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
          className="object-cover"
        />
      </div>

      <div className="flex flex-1 flex-col p-4">
        <h3 className="text-lg font-semibold text-ink">{hotel.name}</h3>
        <p className="mt-1 flex items-center gap-1 text-sm text-muted">
          <MapPin className="h-4 w-4" />
          {hotel.location}
        </p>

        <div className="mt-2 flex items-center gap-2">
          <span className="flex text-amber-500">
            {Array.from({ length: hotel.starRating }).map((_, i) => (
              <Star key={i} className="h-4 w-4 fill-current" />
            ))}
          </span>
          <span className="rounded-md bg-brand px-2 py-0.5 text-xs font-semibold text-white">
            {hotel.guestRating.toFixed(1)}
          </span>
        </div>

        <p className="mt-3 line-clamp-2 text-sm text-muted">{hotel.description}</p>

        <div className="mt-3 flex flex-wrap gap-2">
          {hotel.amenities.slice(0, 3).map((a) => (
            <span key={a} className="rounded-full bg-sand px-2.5 py-1 text-xs text-ink">
              {a}
            </span>
          ))}
        </div>

        <div className="mt-auto flex items-end justify-between pt-4">
          <div>
            <p className="text-xs text-muted">From</p>
            <p className="text-lg font-semibold text-ink">
              {formatPrice(hotel.pricePerNight)}
              <span className="text-sm font-normal text-muted"> / night</span>
            </p>
          </div>
          <Link
            href={`/hotels/${hotel.id}`}
            className="rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-dark"
          >
            View Details
          </Link>
        </div>
      </div>
    </article>
  );
}