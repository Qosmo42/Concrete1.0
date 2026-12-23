
"use client";

import { useActionState, useState } from "react";
import {
  ShoppingCart,
  LoaderCircle,
  Minus,
  Plus,
} from "lucide-react";

import { reserveProductAction } from "@/actions/orders";
import { formatPrice } from "@/lib/format";

type Props = {
  productId: string;
  priceCents: number;
  stock: number;
};

export default function ReservationForm({
  productId,
  priceCents,
  stock,
}: Props) {
  const [requestedQuantity, setQuantity] = useState(1);

  const [state, formAction, pending] = useActionState(
    reserveProductAction,
    {}
  );

  const maxQuantity = Math.min(stock, 10);

  const quantity = Math.max(
    1,
    Math.min(requestedQuantity, maxQuantity)
  );

  const totalCents = priceCents * quantity;

  return (
    <form
      action={formAction}
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
    >
      <input
        type="hidden"
        name="productId"
        value={productId}
      />

      <input
        type="hidden"
        name="quantity"
        value={quantity}
      />

      <div>
        <p className="mb-2 text-sm font-medium text-slate-700">
          Reservation Quantity
        </p>

        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Decrease quantity"
            disabled={quantity <= 1 || pending}
            onClick={() => setQuantity(quantity - 1)}
            className="rounded-lg border border-slate-300 p-3 hover:bg-slate-100 disabled:opacity-40"
          >
            <Minus size={18} />
          </button>

          <span
            aria-live="polite"
            className="min-w-10 text-center text-lg font-semibold"
          >
            {quantity}
          </span>

          <button
            type="button"
            aria-label="Increase quantity"
            disabled={
              quantity >= maxQuantity ||
              stock === 0 ||
              pending
            }
            onClick={() => setQuantity(quantity + 1)}
            className="rounded-lg border border-slate-300 p-3 hover:bg-slate-100 disabled:opacity-40"
          >
            <Plus size={18} />
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-500">
          Maximum 10 units per reservation.
        </p>
      </div>

      <div className="flex items-center justify-between border-t border-slate-200 pt-4">
        <span className="font-medium text-slate-700">
          Estimated Total
        </span>

        <span className="text-xl font-bold text-blue-600">
          {formatPrice(totalCents)}
        </span>
      </div>

      <button
        type="submit"
        disabled={
          pending ||
          stock === 0 ||
          quantity > stock
        }
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-400"
      >
        {pending ? (
          <LoaderCircle
            size={20}
            className="animate-spin"
          />
        ) : (
          <ShoppingCart size={20} />
        )}

        {pending
          ? "Processing Reservation..."
          : stock === 0
            ? "Out of Stock"
            : "Reserve Now"}
      </button>

      {state.error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {state.error}
        </p>
      )}

      <p className="text-xs text-slate-500">
        Availability and final price are verified
        securely when your reservation is submitted.
      </p>
    </form>
  );
}
