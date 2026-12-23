import React, { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { UserProfileLink } from "./common/UserProfileLink";

interface Review {
  id: string;
  authorName: string;
  authorUid?: string;
  companyName?: string;
  text: string;
  rating: number;
  createdAt?: string;
}

const REVIEWS_STORAGE_KEY = "mansa_platform_reviews";

function loadReviews(): Review[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(REVIEWS_STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((review) => review?.text && review?.authorName) : [];
  } catch {
    return [];
  }
}

export const ReviewsSection: React.FC = () => {
  const [reviews, setReviews] = useState<Review[]>(loadReviews);

  useEffect(() => {
    const refresh = () => setReviews(loadReviews());
    window.addEventListener("storage", refresh);
    window.addEventListener("mansa_reviews_updated", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("mansa_reviews_updated", refresh);
    };
  }, []);

  return (
    <section id="avis" className="w-full border-t border-border bg-background py-20 sm:py-24">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-10">
        <div className="mb-10">
          <p className="mb-3 text-xs font-semibold text-primary">Avis</p>
          <h2 className="afhub-display text-5xl text-[#F5F7F8] sm:text-6xl">Ce que pensent les utilisateurs.</h2>
        </div>

        {reviews.length === 0 ? (
          <div className="border-y border-border px-6 py-14 text-center">
            <p className="text-sm font-semibold text-[#D0D6DC]">Aucun avis pour le moment.</p>
          </div>
        ) : (
          <div className="grid gap-px overflow-hidden rounded-[24px] border border-border bg-border md:grid-cols-2 lg:grid-cols-3">
            {reviews.map((review) => (
              <article key={review.id} className="bg-card p-6">
                <div className="mb-4 flex items-center gap-1" aria-label={`${review.rating} étoiles`}>
                  {Array.from({ length: 5 }, (_, index) => (
                    <Star
                      key={index}
                      className={`size-4 ${index < review.rating ? "fill-primary text-primary" : "text-[#A1A8B0]"}`}
                    />
                  ))}
                </div>
                <p className="text-sm leading-relaxed text-[#E5E9EC]">{review.text}</p>
                <footer className="mt-5 border-t border-border pt-4 text-xs text-[#B8C0C8]">
                  <strong className="text-[#F5F7F8]">
                    <UserProfileLink userId={review.authorUid}>{review.authorName}</UserProfileLink>
                  </strong>
                  {review.companyName ? ` · ${review.companyName}` : ""}
                </footer>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
