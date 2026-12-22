import Image from "next/image";
import Link from "next/link";
import SearchBar from "@/components/SearchBar";
import HotelCard from "@/components/HotelCard";
import { getHotels } from "@/lib/hotels";

export const dynamic = "force-dynamic";

const destinationNames = ["Goa", "Udaipur", "Jaipur", "Munnar"];

export default async function HomePage() {
  const hotels = await getHotels();
  const destinations = destinationNames.flatMap((name) => {
    const hotel = hotels.find((h) => h.location.includes(name));
    return hotel ? [{ name, image: hotel.images[0] }] : [];
  });

  return (
    <>
      <section className="bg-sand">
        <div className="relative h-[480px] w-full overflow-hidden">
          <Image
            src="https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1600&q=80"
            alt="Luxury hotel exterior"
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-black/45" />
          <div className="relative mx-auto flex h-full max-w-6xl flex-col justify-center px-4 pb-16">
            <h1 className="text-4xl font-bold text-white md:text-5xl">
              Find Your Perfect Stay
            </h1>
            <p className="mt-3 max-w-xl text-lg text-white/90">
              Handpicked hotels, clear prices and instant booking confirmation.
            </p>
          </div>
        </div>

        <div className="relative z-10 mx-auto -mt-12 max-w-6xl px-4 pb-12">
          <SearchBar />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="flex items-end justify-between">
          <h2 className="text-2xl font-semibold text-ink">Featured hotels</h2>
          <Link href="/hotels" className="text-sm font-medium text-brand hover:text-brand-dark">
            View all
          </Link>
        </div>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {hotels.slice(0, 4).map((hotel) => (
            <HotelCard key={hotel.id} hotel={hotel} />
          ))}
        </div>
      </section>

      <section className="bg-sand">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-2xl font-semibold text-ink">Popular destinations</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {destinations.map((d) => (
              <Link
                key={d.name}
                href={`/hotels?destination=${d.name}`}
                className="group relative block h-56 overflow-hidden rounded-2xl"
              >
                <Image
                  src={d.image}
                  alt={d.name}
                  fill
                  sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                  className="object-cover transition duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-linear-to-t from-black/60 to-transparent" />
                <span className="absolute bottom-4 left-4 text-xl font-semibold text-white">
                  {d.name}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}