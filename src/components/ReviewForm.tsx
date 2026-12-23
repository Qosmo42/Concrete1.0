
"use client";

import { useActionState, useState } from "react";
import {
  Star,
  Send,
  LoaderCircle,
  CheckCircle,
} from "lucide-react";

import { submitReviewAction } from "@/actions/reviews";

type Props = {
  productId: string;
};

const ratingLabels = [
  "",
  "Very poor",
  "Poor",
  "Average",
  "Good",
  "Excellent",
];

export default function ReviewForm({
  productId,
}: Props) {
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");

  const [state, formAction, pending] = useActionState(
    submitReviewAction,
    {}
  );

  const displayedRating = hoverRating || rating;

  if (state.success) {
    return (
      <div
        role="status"
        className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-5 text-green-700"
      >
        <CheckCircle size={24} />

        <p>{state.success}</p>
      </div>
    );
  }

  return (
    <form
      action={formAction}
      className="space-y-5 rounded-xl border border-slate-200 bg-white p-6"
    >
      <input
        type="hidden"
        name="productId"
        value={productId}
      />

      <input
        type="hidden"
        name="rating"
        value={rating}
      />

      <div>
        <h3 className="text-xl font-semibold text-slate-900">
          Write a Review
        </h3>

        <p className="mt-2 text-sm text-slate-600">
          Share your experience with this product.
        </p>
      </div>

      {state.error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {state.error}
        </p>
      )}

      <fieldset>
        <legend className="mb-3 text-sm font-medium text-slate-700">
          Your Rating
        </legend>

        <div
          className="flex flex-wrap items-center gap-2"
          onMouseLeave={() => setHoverRating(0)}
        >
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              disabled={pending}
              aria-label={`${value} out of 5 stars`}
              aria-pressed={rating === value}
              onMouseEnter={() =>
                setHoverRating(value)
              }
              onClick={() => setRating(value)}
              className="rounded p-1 transition-transform hover:scale-110"
            >
              <Star
                size={32}
                className={
                  value <= displayedRating
                    ? "fill-yellow-400 text-yellow-400"
                    : "text-slate-300"
                }
              />
            </button>
          ))}
        </div>

        <p
          aria-live="polite"
          className="mt-2 text-sm text-slate-600"
        >
          {displayedRating > 0
            ? ratingLabels[displayedRating]
            : "Select a star rating"}
        </p>

        {state.fieldErrors?.rating?.[0] && (
          <p className="mt-1 text-sm text-red-600">
            {state.fieldErrors.rating[0]}
          </p>
        )}
      </fieldset>

      <div>
        <label
          htmlFor="review-comment"
          className="text-sm font-medium text-slate-700"
        >
          Your Review
        </label>

        <textarea
          id="review-comment"
          name="comment"
          value={comment}
          onChange={(event) =>
            setComment(event.target.value)
          }
          rows={5}
          minLength={10}
          maxLength={1000}
          required
          disabled={pending}
          placeholder="Describe your experience with this product..."
          className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />

        <div className="mt-1 flex justify-end text-xs text-slate-500">
          {comment.length}/1000
        </div>

        {state.fieldErrors?.comment?.[0] && (
          <p className="mt-1 text-sm text-red-600">
            {state.fieldErrors.comment[0]}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={
          pending ||
          rating === 0 ||
          comment.trim().length < 10
        }
        className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? (
          <LoaderCircle
            size={18}
            className="animate-spin"
          />
        ) : (
          <Send size={18} />
        )}

        {pending ? "Submitting..." : "Submit Review"}
      </button>
    </form>
  );
}
