import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import CancelButton from "@/components/CancelButton";
import { normalizeEmail } from "@/lib/api";
import { formatDate, formatPrice } from "@/lib/format";
import { getHotelById } from "@/lib/hotels";
import { calculateNights } from "@/lib/pricing";
import { findReservation } from "@/lib/reservationStore";

type BookingPageProps = {
  params: Promise<{ bookingId: string }>;
  searchParams: Promise<{ email?: string }>;
};

export default async function BookingPage({ params, searchParams }: BookingPageProps) {
  const { bookingId } = await params;
  const { email } = await searchParams;

  const reservation = await findReservation(bookingId);
  // Same 404 whether the booking is missing or the email is wrong: reveal nothing.
  if (!reservation || reservation.email !== normalizeEmail(email)) {
    notFound();
  }

  const hotel = await getHotelById(reservation.hotelId);
  const room = hotel?.rooms.find((r) => r.id === reservation.roomId);
  const nights = calculateNights(reservation.checkIn, reservation.checkOut);
  const cancelled = reservation.bookingStatus === "cancelled";

  const rows: [string, string][] = [
    ["Hotel", hotel?.name ?? reservation.hotelId],
    ["Location", hotel?.location ?? "-"],
    ["Room type", room?.roomType ?? reservation.roomId],
    ["Check-in", formatDate(reservation.checkIn)],
    ["Check-out", formatDate(reservation.checkOut)],
    ["Nights", String(nights)],
    ["Rooms", String(reservation.numberOfRooms)],
    ["Guests", String(reservation.guests)],
    ["Guest name", reservation.guestName],
    ["Email", reservation.email],
    ["Phone", reservation.phone],
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="flex items-center gap-3">
        {cancelled ? (
          <XCircle className="h-9 w-9 text-red-600" />
        ) : (
          <CheckCircle2 className="h-9 w-9 text-green-600" />
        )}
        <div>
          <h1 className="text-3xl font-bold text-ink">
            {cancelled ? "Reservation cancelled" : "Booking confirmed"}
          </h1>
          <p className="text-muted">
            {cancelled
              ? "This reservation was cancelled and the rooms have been released."
              : "Your rooms are reserved. Keep your booking reference safe."}
          </p>
        </div>
      </div>

      <div className="mt-8 rounded-2xl bg-sand p-5">
        <p className="text-xs uppercase tracking-wide text-muted">Booking reference</p>
        <p className="mt-1 text-2xl font-semibold tracking-wider text-ink">
          {reservation.bookingId}
        </p>
        <p className="mt-2 text-xs text-muted">
          You need this reference and your email to find this booking later.
        </p>
      </div>

      <dl className="mt-6 divide-y divide-stone-200 rounded-2xl bg-white ring-1 ring-stone-200">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 px-5 py-3 text-sm">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right font-medium text-ink">{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 px-5 py-3 text-sm">
          <dt className="text-muted">Status</dt>
          <dd
            className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
              cancelled ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"
            }`}
          >
            {reservation.bookingStatus}
          </dd>
        </div>
        <div className="flex justify-between gap-4 px-5 py-4 text-base font-semibold">
          <dt className="text-ink">Total amount (incl. taxes)</dt>
          <dd className="text-ink">{formatPrice(reservation.totalAmount)}</dd>
        </div>
      </dl>

      <div className="mt-8 flex flex-wrap items-center gap-4">
        {!cancelled && <CancelButton bookingId={reservation.bookingId} email={reservation.email} />}
        <Link
          href={`/my-bookings?email=${encodeURIComponent(reservation.email)}`}
          className="text-sm font-medium text-brand hover:text-brand-dark"
        >
          View all my bookings
        </Link>
        <Link href="/" className="text-sm font-medium text-brand hover:text-brand-dark">
          Back to home
        </Link>
      </div>
    </div>
  );
}