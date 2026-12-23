
import { connection } from "next/server";
import { Star, UserCircle } from "lucide-react";

import {
  getProductReviews,
  getProductReviewSummary,
} from "@/lib/reviews";

type Props = {
  productId: string;
};

function RatingStars({
  rating,
}: {
  rating: number;
}) {
  return (
    <div
      className="flex items-center gap-1"
      aria-label={`${rating} out of 5 stars`}
    >
      {Array.from({ length: 5 }, (_, index) => (
        <Star
          key={index}
          size={18}
          aria-hidden="true"
          className={
            index < Math.round(rating)
              ? "fill-amber-400 text-amber-400"
              : "text-slate-300"
          }
        />
      ))}
    </div>
  );
}

export default async function ProductReviews({
  productId,
}: Props) {
  await connection();

  const [reviews, summary] = await Promise.all([
    getProductReviews(productId),
    getProductReviewSummary(productId),
  ]);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center gap-5">
          <div>
            <p className="text-4xl font-bold text-slate-900">
              {summary.averageRating.toFixed(1)}
              <span className="text-lg text-slate-400">
                /5
              </span>
            </p>

            <div className="mt-2">
              <RatingStars
                rating={summary.averageRating}
              />
            </div>
          </div>

          <div>
            <p className="font-semibold text-slate-900">
              Customer Ratings
            </p>

            <p className="text-sm text-slate-500">
              Based on {summary.totalReviews} reviews
            </p>
          </div>
        </div>
      </div>

      {reviews.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
          <Star
            size={32}
            className="mx-auto mb-3 text-slate-400"
          />

          <p className="font-semibold text-slate-700">
            No reviews yet
          </p>

          <p className="mt-2 text-sm text-slate-500">
            Be the first to review this product
            after completing an order.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((review) => (
            <article
              key={review.id}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="flex items-center gap-3">
                <UserCircle
                  size={36}
                  className="text-slate-400"
                />

                <div>
                  <p className="font-semibold text-slate-900">
                    {review.user.name}
                  </p>

                  <p className="text-xs text-slate-500">
                    {review.createdAt.toLocaleDateString(
                      "en-GB",
                      {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                        timeZone: "UTC",
                      }
                    )}
                  </p>
                </div>
              </div>

              <div className="mt-4">
                <RatingStars rating={review.rating} />
              </div>

              <p className="mt-3 whitespace-pre-wrap leading-relaxed text-slate-600">
                {review.comment}
              </p>
            </article>
          ))}

          {summary.totalReviews > reviews.length && (
            <p className="text-sm text-slate-500">
              Showing the latest {reviews.length} of{" "}
              {summary.totalReviews} reviews.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
