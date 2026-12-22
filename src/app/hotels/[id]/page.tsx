import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, MapPin, Star, Users } from "lucide-react";
import Gallery from "@/components/Gallery";
import { getHotelById } from "@/lib/hotels";
import { formatPrice } from "@/lib/format";

type HotelPageProps = {
  params: Promise<{ id: string }>;
};

export default async function HotelPage({ params }: HotelPageProps) {
  const { id } = await params;
    const hotel = await getHotelById(id);

  if (!hotel) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <Link href="/hotels" className="text-sm font-medium text-brand hover:text-brand-dark">
        ← Back to hotels
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-ink">{hotel.name}</h1>
          <p className="mt-1 flex items-center gap-1 text-muted">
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
        </div>
        <div className="text-right">
          <p className="text-xs text-muted">From</p>
          <p className="text-2xl font-semibold text-ink">
            {formatPrice(hotel.pricePerNight)}
            <span className="text-sm font-normal text-muted"> / night</span>
          </p>
        </div>
      </div>

      <div className="mt-6">
        <Gallery images={hotel.images} name={hotel.name} />
      </div>

      <section className="mt-10 grid gap-10 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="text-xl font-semibold text-ink">About this hotel</h2>
          <p className="mt-3 leading-relaxed text-muted">{hotel.description}</p>
        </div>
        <div>
          <h2 className="text-xl font-semibold text-ink">Amenities</h2>
          <ul className="mt-3 space-y-2">
            {hotel.amenities.map((a) => (
              <li key={a} className="flex items-center gap-2 text-sm text-muted">
                <Check className="h-4 w-4 text-brand" />
                {a}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-xl font-semibold text-ink">Choose your room</h2>
        <div className="mt-6 space-y-4">
          {hotel.rooms.map((room) => (
            <div
              key={room.id}
              className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200 md:flex-row md:items-center md:justify-between"
            >
              <div>
                <h3 className="text-lg font-semibold text-ink">{room.roomType}</h3>
                <p className="mt-1 flex items-center gap-1 text-sm text-muted">
                  <Users className="h-4 w-4" />
                  Sleeps {room.capacity}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {room.amenities.map((a) => (
                    <span key={a} className="rounded-full bg-sand px-2.5 py-1 text-xs text-ink">
                      {a}
                    </span>
                  ))}
                </div>
                <p className="mt-3 text-xs text-muted">
                  {room.totalRooms} rooms of this type. Availability for your dates is
                  checked when you book.
                </p>
              </div>

              <div className="flex items-center gap-6">
                <div className="text-right">
                  <p className="text-xl font-semibold text-ink">{formatPrice(room.pricePerNight)}</p>
                  <p className="text-xs text-muted">per night + taxes</p>
                </div>
                <Link
                  href={`/reserve?hotelId=${hotel.id}&roomId=${room.id}`}
                  className="rounded-xl bg-brand px-5 py-2.5 text-sm font-medium text-white transition hover:bg-brand-dark"
                >
                  Reserve
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}