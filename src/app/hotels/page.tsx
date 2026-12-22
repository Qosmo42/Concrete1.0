import HotelListing from "@/components/HotelListing";
import { getHotels } from "@/lib/hotels";

export const dynamic = "force-dynamic";

type HotelsPageProps = {
  searchParams: Promise<{ destination?: string }>;
};

export default async function HotelsPage({ searchParams }: HotelsPageProps) {
  const { destination = "" } = await searchParams;
  const hotels = await getHotels();

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-ink">Find a hotel</h1>
      <p className="mt-2 text-muted">
        Browse stays and narrow them down by destination, price and rating.
      </p>
      <HotelListing key={destination} hotels={hotels} initialDestination={destination} />
    </div>
  );
}