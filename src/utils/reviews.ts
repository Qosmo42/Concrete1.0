export interface GuestReview {
  id: string;
  propertyId: string;
  authorName: string;
  authorCountry: string;
  authorAvatar?: string;
  rating: number; // 1..5
  title: string;
  comment: string;
  dateIso: string; // YYYY-MM-DD
  stayType: string;
  verifiedStay: boolean;
  photos: string[];
  helpfulCount: number;
}

export interface ReviewSummary {
  average: number;
  count: number;
  verifiedCount: number;
  photoCount: number;
  distribution: { stars: number; count: number; pct: number }[];
}

export type ReviewFilter = "all" | "verified" | "photos";
export type ReviewSort = "recent" | "highest" | "lowest";

export function computeReviewSummary(reviews: GuestReview[]): ReviewSummary {
  const count = reviews.length;
  const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;
  let verifiedCount = 0;
  let photoCount = 0;

  for (const r of reviews) {
    const clamped = Math.max(1, Math.min(5, Math.round(r.rating)));
    counts[clamped] += 1;
    sum += r.rating;
    if (r.verifiedStay) verifiedCount += 1;
    if (r.photos.length > 0) photoCount += r.photos.length;
  }

  const distribution = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: counts[stars],
    pct: count > 0 ? Math.round((counts[stars] / count) * 100) : 0,
  }));

  return {
    average: count > 0 ? Number((sum / count).toFixed(1)) : 0,
    count,
    verifiedCount,
    photoCount,
    distribution,
  };
}

export function filterAndSortReviews(
  reviews: GuestReview[],
  filter: ReviewFilter,
  sort: ReviewSort
): GuestReview[] {
  const filtered = reviews.filter((r) => {
    if (filter === "verified") return r.verifiedStay;
    if (filter === "photos") return r.photos.length > 0;
    return true;
  });

  const sorted = [...filtered];
  if (sort === "highest") {
    sorted.sort((a, b) => b.rating - a.rating || b.dateIso.localeCompare(a.dateIso));
  } else if (sort === "lowest") {
    sorted.sort((a, b) => a.rating - b.rating || b.dateIso.localeCompare(a.dateIso));
  } else {
    sorted.sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }
  return sorted;
}

export function createSeededReviews(
  propertyId: string,
  propertyName: string,
  avatars: string[],
  interiorPhotos: string[]
): GuestReview[] {
  return [
    {
      id: `${propertyId}-rev-1`,
      propertyId,
      authorName: "Kenji Takahashi",
      authorCountry: "Japan",
      authorAvatar: avatars[0],
      rating: 5,
      title: "Golden sunset over the Chao Phraya",
      comment: `Every evening at ${propertyName} felt like a movie scene. The teak craftsmanship, warm lantern light, and effortless river ferry access to Wat Arun and Chinatown made this our favorite stay in Thailand.`,
      dateIso: "2026-11-28",
      stayType: "Couple Stay",
      verifiedStay: true,
      photos: interiorPhotos.slice(0, 2),
      helpfulCount: 19,
    },
    {
      id: `${propertyId}-rev-2`,
      propertyId,
      authorName: "Hannah Lindqvist",
      authorCountry: "Sweden",
      authorAvatar: avatars[1],
      rating: 5,
      title: "Thoughtful hosting from arrival to checkout",
      comment:
        "Ploy arranged a private longtail boat right to the pier and left a handwritten map of quiet morning noodle spots. Spotlessly clean, peaceful, and wonderfully cool inside after exploring the city.",
      dateIso: "2026-11-12",
      stayType: "Family Trip",
      verifiedStay: true,
      photos: interiorPhotos.slice(2, 3),
      helpfulCount: 11,
    },
    {
      id: `${propertyId}-rev-3`,
      propertyId,
      authorName: "Priya Nair",
      authorCountry: "India",
      authorAvatar: avatars[2],
      rating: 4,
      title: "Serene river views & easy city access",
      comment:
        "Loved waking up to the passing river boats and watching dusk turn the sky peach from the terrace. A quick ferry ride puts you right near Old Town street food.",
      dateIso: "2026-10-24",
      stayType: "Solo Retreat",
      verifiedStay: true,
      photos: [],
      helpfulCount: 7,
    },
  ];
}

export function formatReviewDate(dateIso: string): string {
  const parts = dateIso.split("-").map(Number);
  if (parts.length !== 3) return dateIso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
