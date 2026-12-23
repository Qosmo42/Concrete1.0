
"use client";

import { useActionState, useState } from "react";
import { Archive, LoaderCircle } from "lucide-react";

import { archiveProductAction } from "@/actions/products";

type Props = {
  productId: string;
  productTitle: string;
};

export default function ArchiveProductButton({
  productId,
  productTitle,
}: Props) {
  const [confirming, setConfirming] = useState(false);

  const [state, formAction, pending] = useActionState(
    archiveProductAction,
    {}
  );

  if (state.success) {
    return (
      <p
        role="status"
        className="text-xs font-medium text-green-700"
      >
        Archived successfully
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex items-center gap-1 font-medium text-red-600 hover:text-red-800"
        >
          <Archive size={15} />
          Archive
        </button>
      ) : (
        <div className="min-w-52 space-y-3 rounded-lg border border-red-200 bg-red-50 p-3">
          <p className="text-xs font-medium text-red-800">
            Archive {productTitle}?
          </p>

          <p className="text-xs text-slate-600">
            This product will be hidden from the
            marketplace. Existing order records
            will remain unchanged.
          </p>

          <form action={formAction}>
            <input
              type="hidden"
              name="productId"
              value={productId}
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => setConfirming(false)}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={pending}
                className="inline-flex items-center gap-1 rounded-md bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {pending && (
                  <LoaderCircle
                    size={14}
                    className="animate-spin"
                  />
                )}

                {pending ? "Archiving..." : "Confirm"}
              </button>
            </div>
          </form>
        </div>
      )}

      {state.error && (
        <p role="alert" className="text-xs text-red-600">
          {state.error}
        </p>
      )}
    </div>
  );
}
