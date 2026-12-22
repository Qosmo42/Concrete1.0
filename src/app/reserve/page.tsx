import Link from "next/link";
import { notFound } from "next/navigation";
import ReservationForm from "@/components/ReservationForm";
import { getHotelById } from "@/lib/hotels";

type ReservePageProps = {
  searchParams: Promise<{
    hotelId?: string;
    roomId?: string;
    checkIn?: string;
    checkOut?: string;
    guests?: string;
  }>;
};

export default async function ReservePage({ searchParams }: ReservePageProps) {
  const { hotelId, roomId, checkIn = "", checkOut = "", guests } = await searchParams;

  const hotel = hotelId ? await getHotelById(hotelId) : null;
  const room = hotel?.rooms.find((r) => r.id === roomId);

  if (!hotel || !room) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <Link
        href={`/hotels/${hotel.id}`}
        className="text-sm font-medium text-brand hover:text-brand-dark"
      >
        ← Back to {hotel.name}
      </Link>
      <h1 className="mt-4 text-3xl font-bold text-ink">Reserve your stay</h1>
      <p className="mt-2 text-muted">
        Enter the guest details and dates. The price updates as you choose.
      </p>

      <ReservationForm
        hotelId={hotel.id}
        hotelName={hotel.name}
        room={room}
        initialCheckIn={checkIn}
        initialCheckOut={checkOut}
        initialGuests={Number(guests) || 2}
      />
    </div>
  );
}