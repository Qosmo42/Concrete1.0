"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function MyBookingsForm({ initialEmail }: { initialEmail: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    setError("");
    const cleanReference = reference.trim().toUpperCase();
    const query = encodeURIComponent(cleanEmail);
    router.push(
      cleanReference
        ? `/booking/${encodeURIComponent(cleanReference)}?email=${query}`
        : `/my-bookings?email=${query}`
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4 rounded-2xl bg-sand p-6">
      <div>
        <label htmlFor="lookup-email" className="text-sm font-medium text-ink">
          Email used for the booking
        </label>
        <input
          id="lookup-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-brand"
        />
      </div>
      <div>
        <label htmlFor="lookup-ref" className="text-sm font-medium text-ink">
          Booking reference (optional)
        </label>
        <input
          id="lookup-ref"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="HB-1A2B3C4D"
          className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-brand"
        />
        <p className="mt-1 text-xs text-muted">Leave empty to see all bookings for this email.</p>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        className="rounded-xl bg-brand px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-dark"
      >
        Find my bookings
      </button>
    </form>
  );
}