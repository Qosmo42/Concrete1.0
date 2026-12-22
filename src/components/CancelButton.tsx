"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type CancelButtonProps = {
  bookingId: string;
  email: string;
};

export default function CancelButton({ bookingId, email }: CancelButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleCancel() {
    if (!window.confirm("Cancel this reservation? This cannot be undone.")) return;

    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/reservations/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, bookingStatus: "cancelled" }),
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.error ?? "Could not cancel the reservation.");
        return;
      }
      router.refresh(); // re-run the server page so it shows the new status
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <button
        onClick={handleCancel}
        disabled={loading}
        className="rounded-xl border border-red-200 px-5 py-2.5 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? "Cancelling..." : "Cancel reservation"}
      </button>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}