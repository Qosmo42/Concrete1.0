
"use client";

import { useActionState, useState } from "react";
import {
  XCircle,
  LoaderCircle,
  AlertTriangle,
} from "lucide-react";

import { cancelOrderAction } from "@/actions/orders";

type Props = {
  orderId: string;
};

export default function CancelOrderButton({
  orderId,
}: Props) {
  const [confirming, setConfirming] = useState(false);

  const [state, formAction, pending] = useActionState(
    cancelOrderAction,
    {}
  );

  if (state.success) {
    return (
      <p
        role="status"
        className="rounded-lg bg-green-50 p-3 text-sm text-green-700"
      >
        {state.success}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50"
        >
          <XCircle size={18} />
          Cancel Order
        </button>
      ) : (
        <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4">
          <div className="flex items-center gap-2 font-semibold text-red-800">
            <AlertTriangle size={20} />
            Confirm Cancellation
          </div>

          <p className="text-sm text-red-700">
            Are you sure you want to cancel this order?
            Reserved quantities will be returned to
            available stock.
          </p>

          <form
            action={formAction}
            className="flex flex-wrap gap-2"
          >
            <input
              type="hidden"
              name="orderId"
              value={orderId}
            />

            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
            >
              Keep Order
            </button>

            <button
              type="submit"
              disabled={pending}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {pending && (
                <LoaderCircle
                  size={16}
                  className="animate-spin"
                />
              )}

              {pending
                ? "Cancelling..."
                : "Confirm Cancellation"}
            </button>
          </form>
        </div>
      )}

      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
    </div>
  );
}
