
import Link from "next/link";
import {
  ShieldCheck,
  CheckCircle,
  Info,
} from "lucide-react";

import { getCurrentUser } from "@/lib/auth";
import { getReviewEligibility } from "@/lib/reviews";
import ReviewForm from "@/components/ReviewForm";

type Props = {
  productId: string;
};

export default async function ReviewControl({
  productId,
}: Props) {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-sm text-slate-600">
          Log in to review products you have purchased.
        </p>

        <Link
          href={`/login?next=${encodeURIComponent(
            `/products/${productId}`
          )}`}
          className="mt-3 inline-flex font-medium text-blue-600 hover:underline"
        >
          Login to Write a Review
        </Link>
      </div>
    );
  }

  if (user.role !== "BUYER") {
    return (
      <p className="rounded-lg bg-slate-100 p-4 text-sm text-slate-600">
        Only buyer accounts can submit product reviews.
      </p>
    );
  }

  const eligibility = await getReviewEligibility(
    user.id,
    productId
  );

  if (eligibility.hasReviewed) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">
        <CheckCircle size={20} />

        You have already reviewed this product.
      </div>
    );
  }

  if (!eligibility.hasCompletedOrder) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-700">
        <Info size={20} className="shrink-0" />

        You can review this product after completing
        an order for it.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm font-medium text-green-700">
        <ShieldCheck size={20} />

        Verified purchase — You are eligible to review
        this product.
      </div>

      <ReviewForm productId={productId} />
    </div>
  );
}
