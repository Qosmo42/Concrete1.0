import Link from "next/link";
import MyBookingsForm from "@/components/MyBookingsForm";
import { normalizeEmail } from "@/lib/api";
import { formatDate, formatPrice } from "@/lib/format";
import { getHotels } from "@/lib/hotels";
import { listReservationsByEmail } from "@/lib/reservationStore";

export const dynamic = "force-dynamic";

type MyBookingsPageProps = {
  searchParams: Promise<{ email?: string }>;
};

export default async function MyBookingsPage({ searchParams }: MyBookingsPageProps) {
  const { email = "" } = await searchParams;
  const cleanEmail = normalizeEmail(email);

  const [reservations, hotels] = cleanEmail
    ? await Promise.all([listReservationsByEmail(cleanEmail), getHotels()])
    : [[], []];
  const hotelName = (id: string) => hotels.find((h) => h.id === id)?.name ?? id;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold text-ink">My bookings</h1>
      <p className="mt-2 text-muted">Find a reservation using the email you booked with.</p>

      <div className="mt-6">
        <MyBookingsForm initialEmail={cleanEmail} />
      </div>

      {cleanEmail && (
        <div className="mt-8">
          {reservations.length === 0 ? (
            <p className="rounded-2xl bg-white p-6 text-center text-muted ring-1 ring-stone-200">
              No bookings found for {cleanEmail}.
            </p>
          ) : (
            <ul className="space-y-4">
              {reservations.map((r) => (
                <li key={r.bookingId}>
                  <Link
                    href={`/booking/${r.bookingId}?email=${encodeURIComponent(cleanEmail)}`}
                    className="block rounded-2xl bg-white p-5 ring-1 ring-stone-200 transition hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-semibold text-ink">{hotelName(r.hotelId)}</p>
                        <p className="text-sm text-muted">
                          {formatDate(r.checkIn)} to {formatDate(r.checkOut)} · {r.numberOfRooms}{" "}
                          room(s)
                        </p>
                        <p className="mt-1 text-xs tracking-wider text-muted">{r.bookingId}</p>
                      </div>
                      <div className="text-right">
                        <span
                          className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                            r.bookingStatus === "cancelled"
                              ? "bg-red-100 text-red-700"
                              : "bg-green-100 text-green-700"
                          }`}
                        >
                          {r.bookingStatus}
                        </span>
                        <p className="mt-2 text-sm font-semibold text-ink">
                          {formatPrice(r.totalAmount)}
                        </p>
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}