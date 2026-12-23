
"use client";

import { useActionState, useState } from "react";
import {
  CheckCircle,
  PackageCheck,
  LoaderCircle,
} from "lucide-react";

import {
  updateVendorOrderAction,
} from "@/actions/vendor-orders";

type Props = {
  orderId: string;

  status:
    | "RESERVED"
    | "CONFIRMED"
    | "COMPLETED"
    | "CANCELLED";
};

export default function VendorOrderActions({
  orderId,
  status,
}: Props) {
  const [confirming, setConfirming] = useState(false);

  const [state, formAction, pending] = useActionState(
    updateVendorOrderAction,
    {}
  );

  if (
    status === "COMPLETED" ||
    status === "CANCELLED"
  ) {
    return null;
  }

  const isConfirmation = status === "RESERVED";

  const intent = isConfirmation
    ? "confirm"
    : "complete";

  const label = isConfirmation
    ? "Confirm Order"
    : "Complete Order";

  const Icon = isConfirmation
    ? CheckCircle
    : PackageCheck;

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
          className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-green-700"
        >
          <Icon size={18} />
          {label}
        </button>
      ) : (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <h3 className="font-semibold text-slate-900">
            {label}
          </h3>

          <p className="text-sm text-slate-600">
            {isConfirmation
              ? "Confirm that you accept this buyer's reservation."
              : "Confirm that this order has been fulfilled."}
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

            <input
              type="hidden"
              name="intent"
              value={intent}
            />

            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={pending}
              className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
            >
              {pending ? (
                <LoaderCircle
                  size={17}
                  className="animate-spin"
                />
              ) : (
                <Icon size={17} />
              )}

              {pending ? "Updating..." : label}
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
