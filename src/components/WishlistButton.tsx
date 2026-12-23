
"use client";

import { useActionState } from "react";
import { Heart, LoaderCircle, Trash2 } from "lucide-react";

import { wishlistAction } from "@/actions/wishlist";

type Props = {
  productId: string;
  initialSaved: boolean;
  variant?: "default" | "remove";
};

export default function WishlistButton({
  productId,
  initialSaved,
  variant = "default",
}: Props) {
  const [state, formAction, pending] = useActionState(
    wishlistAction,
    {}
  );

  const saved = state.saved ?? initialSaved;

  return (
    <div className="space-y-2">
      <form action={formAction}>
        <input
          type="hidden"
          name="productId"
          value={productId}
        />

        <input
          type="hidden"
          name="intent"
          value={
            variant === "remove" || saved
              ? "remove"
              : "add"
          }
        />

        <button
          type="submit"
          disabled={pending}
          aria-pressed={
            variant === "default" ? saved : undefined
          }
          className={`inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium transition disabled:opacity-50 ${
            saved || variant === "remove"
              ? "border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
              : "border-slate-300 bg-white text-slate-700 hover:border-red-300 hover:text-red-600"
          }`}
        >
          {pending ? (
            <LoaderCircle
              size={19}
              className="animate-spin"
            />
          ) : variant === "remove" ? (
            <Trash2 size={19} />
          ) : (
            <Heart
              size={19}
              fill={saved ? "currentColor" : "none"}
            />
          )}

          {pending
            ? "Updating..."
            : variant === "remove"
              ? "Remove"
              : saved
                ? "Saved to Wishlist"
                : "Add to Wishlist"}
        </button>
      </form>

      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}

      {state.success && (
        <p role="status" className="text-sm text-green-700">
          {state.success}
        </p>
      )}
    </div>
  );
}
