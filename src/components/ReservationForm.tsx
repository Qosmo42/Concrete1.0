"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatPrice } from "@/lib/format";
import { calculateNights, calculatePrice } from "@/lib/pricing";
import {
  validateReservation,
  todayString,
  type FormErrors,
  type ReservationFormValues,
} from "@/lib/validation";
import type { Room } from "@/types/hotel";

type ReservationFormProps = {
  hotelId: string;
  hotelName: string;
  room: Room;
  initialCheckIn: string;
  initialCheckOut: string;
  initialGuests: number;
};

const inputClass =
  "mt-1 w-full rounded-xl border border-stone-300 px-4 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

export default function ReservationForm({
  hotelId,
  hotelName,
  room,
  initialCheckIn,
  initialCheckOut,
  initialGuests,
}: ReservationFormProps) {
  const router = useRouter();

  const [values, setValues] = useState<ReservationFormValues>({
    guestName: "",
    email: "",
    phone: "",
    checkIn: initialCheckIn,
    checkOut: initialCheckOut,
    guests: Math.min(initialGuests, room.capacity),
    numberOfRooms: 1,
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const { name, value, type } = event.target;
    setValues((previous) => ({
      ...previous,
      [name]: type === "number" ? Number(value) : value,
    }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError("");

    const foundErrors = validateReservation(values, room);
    setErrors(foundErrors);
    if (Object.keys(foundErrors).length > 0) return;

    setSubmitting(true);
    try {
      const response = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, hotelId, roomId: room.id }),
      });
      const data = await response.json();

      if (response.status === 201) {
        // Keep the button disabled while the next page loads: no double bookings.
        setDone(true);
        router.push(
          `/booking/${data.bookingId}?email=${encodeURIComponent(data.email)}`
        );
        return;
      }

      if (response.status === 400 && data.details) {
        setErrors(data.details as FormErrors);
      }
      setServerError(data.error ?? "Something went wrong. Please try again.");
    } catch {
      setServerError("Could not reach the server. Please check your connection.");
    } finally {
      setSubmitting(false);
    }
  }

  const nights = calculateNights(values.checkIn, values.checkOut);
  const price = calculatePrice(room.pricePerNight, nights, values.numberOfRooms || 1);
  const today = todayString();

  function field(
    name: keyof ReservationFormValues,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {}
  ) {
    return (
      <div>
        <label htmlFor={name} className="text-sm font-medium text-ink">
          {label}
        </label>
        <input
          id={name}
          name={name}
          value={values[name]}
          onChange={handleChange}
          className={inputClass}
          {...props}
        />
        {errors[name] && <p className="mt-1 text-xs text-red-600">{errors[name]}</p>}
      </div>
    );
  }

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-3">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-5 rounded-2xl bg-white p-6 ring-1 ring-stone-200 lg:col-span-2"
      >
        <div className="grid gap-5 sm:grid-cols-2">
          {field("guestName", "Guest name", { type: "text", placeholder: "Full name" })}
          {field("email", "Email", { type: "email", placeholder: "you@example.com" })}
          {field("phone", "Phone", { type: "tel", placeholder: "9876543210" })}
          {field("numberOfRooms", "Rooms", { type: "number", min: 1, max: room.totalRooms })}
          {field("checkIn", "Check-in", { type: "date", min: today })}
          {field("checkOut", "Check-out", { type: "date", min: values.checkIn || today })}
          {field("guests", "Guests", { type: "number", min: 1 })}
        </div>

        {serverError && (
          <p
            role="alert"
            className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200"
          >
            {serverError}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || done}
          className="w-full rounded-xl bg-brand px-6 py-3 font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60"
        >
          {done ? "Booked! Redirecting..." : submitting ? "Booking..." : "Confirm reservation"}
        </button>
      </form>

      <aside className="h-fit rounded-2xl bg-sand p-6">
        <h2 className="text-lg font-semibold text-ink">{hotelName}</h2>
        <p className="text-sm text-muted">{room.roomType}</p>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">
              {formatPrice(room.pricePerNight)} x {nights} night(s) x {price.rooms} room(s)
            </dt>
            <dd>{formatPrice(price.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Taxes (12%)</dt>
            <dd>{formatPrice(price.taxes)}</dd>
          </div>
          <div className="flex justify-between border-t border-stone-300 pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd>{formatPrice(price.total)}</dd>
          </div>
        </dl>
      </aside>
    </div>
  );
}