
"use client";

import { useActionState } from "react";
import {
  CheckCircle,
  LoaderCircle,
} from "lucide-react";

import { approveVendorAction } from "@/actions/admin";

type Props = {
  vendorId: string;
};

export default function ApproveVendorButton({
  vendorId,
}: Props) {
  const [state, formAction, pending] =
    useActionState(approveVendorAction, {});

  return (
    <div className="space-y-2">
      <form action={formAction}>
        <input
          type="hidden"
          name="vendorId"
          value={vendorId}
        />

        <button
          type="submit"
          disabled={pending || Boolean(state.success)}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? (
            <LoaderCircle
              size={16}
              className="animate-spin"
            />
          ) : (
            <CheckCircle size={16} />
          )}

          {pending
            ? "Approving..."
            : state.success
              ? "Approved"
              : "Approve Vendor"}
        </button>
      </form>

      {state.error && (
        <p
          role="alert"
          className="text-sm text-red-600"
        >
          {state.error}
        </p>
      )}

      {state.success && (
        <p
          role="status"
          className="text-sm text-green-700"
        >
          {state.success}
        </p>
      )}
    </div>
  );
}
