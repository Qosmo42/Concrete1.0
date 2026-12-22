import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  ShieldCheck,
  Star,
  ThumbsUp,
  Trash2,
  Upload,
} from "lucide-react";
import { WORLD_COUNTRIES, countryFlagEmoji } from "../data/worldCountries";
import {
  computeReviewSummary,
  filterAndSortReviews,
  formatReviewDate,
  type GuestReview,
  type ReviewFilter,
  type ReviewSort,
} from "../utils/reviews";

interface ReviewsSectionProps {
  propertyId: string;
  propertyName: string;
  reviews: GuestReview[];
  isVerifiedGuest: boolean;
  helpfulIds: string[];
  onAddReview: (
    review: Omit<GuestReview, "id" | "dateIso" | "helpfulCount" | "verifiedStay">
  ) => void;
  onToggleHelpful: (reviewId: string) => void;
  onOpenPhoto: (src: string, alt: string) => void;
  openComposerSignal: number;
}

const STAY_TYPES = [
  "Couple Stay",
  "Family Trip",
  "Solo Retreat",
  "Friends Getaway",
  "Business Trip",
];

const MAX_PHOTOS = 4;

async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) {
        reject(new Error("Empty image data"));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        try {
          const maxDim = 900;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height / width) * maxDim);
              width = maxDim;
            } else {
              width = Math.round((width / height) * maxDim);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL("image/jpeg", 0.72);
          resolve(compressed);
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "G";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ReviewsSection({
  propertyId,
  propertyName,
  reviews,
  isVerifiedGuest,
  helpfulIds,
  onAddReview,
  onToggleHelpful,
  onOpenPhoto,
  openComposerSignal,
}: ReviewsSectionProps) {
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [sort, setSort] = useState<ReviewSort>("recent");
  const [composerOpen, setComposerOpen] = useState(false);

  // Form state
  const [authorName, setAuthorName] = useState("");
  const [authorCountry, setAuthorCountry] = useState("India");
  const [stayType, setStayType] = useState(STAY_TYPES[0]);
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState("");
  const [justSubmitted, setJustSubmitted] = useState(false);

  const sectionRef = useRef<HTMLElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const countryFlags = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of WORLD_COUNTRIES) {
      map.set(c.name.toLowerCase(), countryFlagEmoji(c.code));
    }
    return map;
  }, []);

  const summary = useMemo(() => computeReviewSummary(reviews), [reviews]);
  const displayedReviews = useMemo(
    () => filterAndSortReviews(reviews, filter, sort),
    [reviews, filter, sort]
  );

  // Open & scroll to composer when "Rate Now" is clicked at top of detail modal
  useEffect(() => {
    if (openComposerSignal > 0) {
      setComposerOpen(true);
      setJustSubmitted(false);
      setTimeout(() => {
        composerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
    }
  }, [openComposerSignal]);

  // Reset local form & filters when switching to a different property
  useEffect(() => {
    setFilter("all");
    setSort("recent");
    setComposerOpen(false);
    setFormError("");
    setJustSubmitted(false);
    setPhotos([]);
    setTitle("");
    setComment("");
    setRating(5);
  }, [propertyId]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const remainingSlots = MAX_PHOTOS - photos.length;
    if (remainingSlots <= 0) {
      setFormError(`You can upload up to ${MAX_PHOTOS} photos per review.`);
      e.target.value = "";
      return;
    }

    const imageFiles = files.filter((f) => f.type.startsWith("image/")).slice(0, remainingSlots);
    if (imageFiles.length === 0) {
      setFormError("Please select valid image files (JPG, PNG, or WebP).");
      e.target.value = "";
      return;
    }

    setUploading(true);
    setFormError("");
    try {
      const processed = await Promise.all(imageFiles.map((f) => compressImageFile(f)));
      setPhotos((prev) => [...prev, ...processed].slice(0, MAX_PHOTOS));
    } catch {
      setFormError("Could not process one of the selected photos. Please try another.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleRemovePhoto = (idx: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = authorName.trim();
    const trimmedTitle = title.trim();
    const trimmedComment = comment.trim();

    if (!trimmedName) {
      setFormError("Please enter your name.");
      return;
    }
    if (!trimmedTitle) {
      setFormError("Please add a short headline for your review.");
      return;
    }
    if (trimmedComment.length < 10) {
      setFormError("Please share at least a brief sentence (10+ characters) about your stay.");
      return;
    }

    onAddReview({
      propertyId,
      authorName: trimmedName,
      authorCountry,
      rating,
      title: trimmedTitle,
      comment: trimmedComment,
      stayType,
      photos,
    });

    setAuthorName("");
    setTitle("");
    setComment("");
    setRating(5);
    setPhotos([]);
    setFormError("");
    setComposerOpen(false);
    setJustSubmitted(true);
    setFilter("all");
    setSort("recent");
  };

  return (
    <section
      ref={sectionRef}
      id="guest-reviews"
      aria-labelledby="guest-reviews-heading"
      className="detail-rise mt-16 pt-12 border-t border-[var(--ink)]/10"
      style={{ animationDelay: "610ms" }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
        <div>
          <h2
            id="guest-reviews-heading"
            className="font-display text-[var(--ink)] leading-[1.12]"
            style={{ fontSize: "clamp(24px, 2.2vw, 32px)" }}
          >
            Guest Reviews &amp; Ratings
          </h2>
          <p className="mt-1 text-[13.5px] text-[var(--ink-muted)] tabular-nums">
            {summary.count} {summary.count === 1 ? "review" : "reviews"} · {summary.verifiedCount}{" "}
            verified {summary.verifiedCount === 1 ? "stay" : "stays"} · {summary.photoCount} guest{" "}
            {summary.photoCount === 1 ? "photo" : "photos"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setComposerOpen((prev) => !prev);
            setJustSubmitted(false);
          }}
          className="px-5 py-2.5 rounded-full text-[13.5px] font-medium transition-all whitespace-nowrap flex items-center gap-2 bg-[var(--ink)] text-white hover:opacity-90"
        >
          <Camera size={15} strokeWidth={1.75} />
          <span>{composerOpen ? "Close Review Form" : "Write a Review"}</span>
        </button>
      </div>

      {/* Confirmation Banner */}
      {justSubmitted && (
        <div className="popover-drop mb-6 px-4 py-3 rounded-2xl bg-[#eef8f2] border border-[#1f8f54]/20 text-[#186b40] flex items-center gap-2.5 text-[13.5px]">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>
            Thank you! Your review for <strong>{propertyName}</strong> is now live
            {isVerifiedGuest ? " with a Verified Stay badge." : "."}
          </span>
        </div>
      )}

      {/* Rating Breakdown Summary Card */}
      <div
        className="rounded-[20px] p-6 mb-7 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6 items-center"
        style={{
          background: "linear-gradient(135deg, #fdf0e7 0%, #fbe7da 100%)",
          border: "1px solid rgba(29, 26, 28, 0.06)",
        }}
      >
        <div className="text-center md:text-left md:border-r md:border-[var(--ink)]/10 md:pr-6">
          <div className="flex items-baseline justify-center md:justify-start gap-1.5 tabular-nums">
            <span className="font-display text-[52px] leading-none text-[var(--ink)]">
              {summary.average.toFixed(1)}
            </span>
            <span className="text-[15px] text-[var(--ink-muted)]">/ 5.0</span>
          </div>
          <div
            className="flex items-center justify-center md:justify-start gap-1 mt-2"
            aria-label={`Average rating ${summary.average} out of 5`}
          >
            {[1, 2, 3, 4, 5].map((s) => (
              <Star
                key={s}
                size={15}
                fill={s <= Math.round(summary.average) ? "var(--star-yellow)" : "none"}
                color={s <= Math.round(summary.average) ? "#d89e00" : "#b9aaaf"}
                strokeWidth={1.6}
              />
            ))}
          </div>
          <p className="mt-2 text-[12.5px] text-[var(--ink-muted)]">
            Based on {summary.count} {summary.count === 1 ? "stay" : "stays"}
          </p>
        </div>

        <div className="space-y-2">
          {summary.distribution.map((row) => (
            <div key={row.stars} className="flex items-center gap-3 text-[12.5px] tabular-nums">
              <span className="w-10 text-[var(--ink-muted)] font-medium shrink-0">
                {row.stars} star{row.stars === 1 ? "" : "s"}
              </span>
              <div className="flex-1 h-2.5 rounded-full bg-white/80 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${row.pct}%`,
                    backgroundColor: "var(--orange)",
                  }}
                />
              </div>
              <span className="w-9 text-right text-[var(--ink-muted)] shrink-0">{row.pct}%</span>
            </div>
          ))}
        </div>
      </div>

      {/* Write a Review Composer */}
      {composerOpen && (
        <div
          ref={composerRef}
          className="popover-drop mb-8 rounded-[20px] bg-white p-6"
          style={{
            boxShadow: "0 16px 48px rgba(100, 60, 50, 0.12)",
            border: "1px solid rgba(29, 26, 28, 0.08)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="font-display text-[22px] text-[var(--ink)]">
                Share your experience at {propertyName}
              </h3>
              <p className="text-[12.5px] text-[var(--ink-muted)] mt-0.5">
                {isVerifiedGuest
                  ? "Your booking matches this property — your review will earn a Verified Stay badge."
                  : "No reservation found yet for this stay — your feedback will be posted as a Guest Review."}
              </p>
            </div>
            {isVerifiedGuest && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#eef8f2] text-[#186b40] text-[12px] font-semibold">
                <ShieldCheck size={14} />
                Verified Stay Eligible
              </span>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Star Picker */}
            <div>
              <span className="block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-light)] mb-2">
                Your Rating
              </span>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    aria-label={`Select ${num} ${num === 1 ? "star" : "stars"}`}
                    onClick={() => setRating(num)}
                    className="p-1 rounded-lg transition-transform hover:scale-110"
                  >
                    <Star
                      size={24}
                      fill={num <= rating ? "var(--star-yellow)" : "none"}
                      color={num <= rating ? "#d89e00" : "#c6b9bd"}
                      strokeWidth={1.6}
                    />
                  </button>
                ))}
                <span className="ml-2 text-[13.5px] font-semibold text-[var(--ink)] tabular-nums">
                  {rating}.0 / 5.0
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <label className="block">
                <span className="block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-light)] mb-1.5">
                  Your Name
                </span>
                <input
                  type="text"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="e.g. Aarav Mehta"
                  aria-label="Reviewer name"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f2f2] text-[13.5px] text-[var(--ink)] placeholder:text-[var(--ink-light)] border border-transparent outline-none focus:outline-none focus:border-[var(--ink)]/40"
                />
              </label>

              <label className="block">
                <span className="block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-light)] mb-1.5">
                  Country
                </span>
                <select
                  value={authorCountry}
                  onChange={(e) => setAuthorCountry(e.target.value)}
                  aria-label="Reviewer country"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f2f2] text-[13.5px] text-[var(--ink)] border border-transparent outline-none focus:outline-none focus:border-[var(--ink)]/40"
                >
                  {WORLD_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.name}>
                      {countryFlagEmoji(c.code)} {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-light)] mb-1.5">
                  Stay Type
                </span>
                <select
                  value={stayType}
                  onChange={(e) => setStayType(e.target.value)}
                  aria-label="Stay type"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f2f2] text-[13.5px] text-[var(--ink)] border border-transparent outline-none focus:outline-none focus:border-[var(--ink)]/40"
                >
                  {STAY_TYPES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block">
              <span className="block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-light)] mb-1.5">
                Review Headline
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Sum up your stay in a few words"
                aria-label="Review headline"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f2f2] text-[13.5px] text-[var(--ink)] placeholder:text-[var(--ink-light)] border border-transparent outline-none focus:outline-none focus:border-[var(--ink)]/40"
              />
            </label>

            <label className="block">
              <span className="block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-light)] mb-1.5">
                Your Review
              </span>
              <textarea
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Tell future travelers about the atmosphere, views, host hospitality, and nearby spots..."
                aria-label="Review comment"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f2f2] text-[13.5px] text-[var(--ink)] placeholder:text-[var(--ink-light)] border border-transparent outline-none focus:outline-none focus:border-[var(--ink)]/40 resize-none"
              />
            </label>

            {/* Photo Upload */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-light)]">
                  Add Photos ({photos.length}/{MAX_PHOTOS})
                </span>
                <button
                  type="button"
                  disabled={photos.length >= MAX_PHOTOS || uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-medium border border-[var(--ink)]/20 text-[var(--ink)] hover:bg-[#fdf0e7] disabled:opacity-40 transition-colors"
                >
                  <Upload size={13} />
                  <span>{uploading ? "Processing..." : "Upload Photos"}</span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                aria-label="Upload review photos"
                onChange={handlePhotoUpload}
                className="hidden"
              />

              {photos.length > 0 ? (
                <div className="flex flex-wrap gap-3 mt-2">
                  {photos.map((src, idx) => (
                    <div
                      key={`${idx}-${src.slice(0, 24)}`}
                      className="relative w-20 h-20 rounded-xl overflow-hidden border border-[var(--ink)]/10 bg-[#fbe7da]/50 group"
                    >
                      <img src={src} alt={`Upload preview ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        aria-label={`Remove uploaded photo ${idx + 1}`}
                        onClick={() => handleRemovePhoto(idx)}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-[#b42318] transition-colors"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full border border-dashed border-[var(--ink)]/20 rounded-xl py-4 px-4 text-center text-[13px] text-[var(--ink-muted)] hover:bg-[#fdf0e7]/60 transition-colors"
                >
                  Attach up to {MAX_PHOTOS} photos from your trip (JPG, PNG, WebP)
                </button>
              )}
            </div>

            {formError && <p className="text-[12.5px] text-[#b42318] font-medium">{formError}</p>}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="px-4 py-2 rounded-full text-[13px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 rounded-full text-[13.5px] font-semibold text-white transition-all hover:brightness-105"
                style={{
                  backgroundColor: "var(--orange)",
                  boxShadow: "0 8px 20px rgba(243, 148, 25, 0.25)",
                }}
              >
                Publish Review
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filter & Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "all", label: `All Reviews (${summary.count})` },
              { id: "verified", label: `Verified Stays (${summary.verifiedCount})` },
              {
                id: "photos",
                label: `With Photos (${reviews.filter((r) => r.photos.length > 0).length})`,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              aria-pressed={filter === item.id}
              className={`px-4 py-1.5 rounded-full text-[12.5px] font-medium transition-colors whitespace-nowrap tabular-nums ${
                filter === item.id
                  ? "bg-[var(--ink)] text-white"
                  : "bg-[#f6eee9] text-[var(--ink-muted)] hover:bg-[#fbe7da]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="reviews-sort" className="text-[12.5px] text-[var(--ink-muted)]">
            Sort
          </label>
          <select
            id="reviews-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as ReviewSort)}
            className="rounded-xl bg-[#f6eee9] border border-[var(--ink)]/10 px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink)] focus:outline-none focus:border-[var(--ink)]"
          >
            <option value="recent">Most Recent</option>
            <option value="highest">Highest Rated</option>
            <option value="lowest">Lowest Rated</option>
          </select>
        </div>
      </div>

      {/* Review Cards List */}
      {displayedReviews.length === 0 ? (
        <div className="rounded-2xl bg-[#fdf0e7]/60 p-8 text-center border border-[var(--ink)]/8">
          <p className="text-[14.5px] font-medium text-[var(--ink)]">
            No reviews match this filter yet.
          </p>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="mt-3 text-[13px] font-medium underline underline-offset-2 text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            Show all reviews
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {displayedReviews.map((review) => {
            const isHelpful = helpfulIds.includes(review.id);
            const flag = countryFlags.get(review.authorCountry.toLowerCase()) ?? "";
            return (
              <article
                key={review.id}
                className="rounded-[18px] bg-white p-5 flex flex-col justify-between gap-4 border border-[var(--ink)]/8"
                style={{ boxShadow: "0 10px 28px rgba(100, 60, 50, 0.05)" }}
              >
                <div>
                  {/* Reviewer Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {review.authorAvatar ? (
                        <img
                          src={review.authorAvatar}
                          alt={review.authorName}
                          className="w-11 h-11 rounded-full object-cover shrink-0 border border-[#f7d9c6]"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-[#f7d9c6] text-[var(--ink)] text-[14px] font-semibold flex items-center justify-center shrink-0">
                          {initialsFromName(review.authorName)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[14.5px] font-semibold text-[var(--ink)] truncate">
                          {review.authorName}
                        </p>
                        <p className="text-[12px] text-[var(--ink-light)] truncate">
                          {flag ? `${flag} ` : ""}
                          {review.authorCountry} · {review.stayType} ·{" "}
                          {formatReviewDate(review.dateIso)}
                        </p>
                      </div>
                    </div>

                    {review.verifiedStay ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#eef8f2] text-[#186b40] text-[11px] font-semibold shrink-0 whitespace-nowrap">
                        <ShieldCheck size={12} strokeWidth={2.2} />
                        Verified Stay
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#f4f2f2] text-[var(--ink-muted)] text-[11px] font-medium shrink-0 whitespace-nowrap">
                        Guest Review
                      </span>
                    )}
                  </div>

                  {/* Stars + Headline + Comment */}
                  <div className="flex items-center gap-1 mt-3.5" aria-label={`${review.rating} out of 5 stars`}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        size={13}
                        fill={s <= review.rating ? "var(--star-yellow)" : "none"}
                        color={s <= review.rating ? "#d89e00" : "#cfc2c6"}
                        strokeWidth={1.6}
                      />
                    ))}
                  </div>

                  <h3 className="mt-2 text-[15.5px] font-semibold text-[var(--ink)] leading-snug">
                    {review.title}
                  </h3>
                  <p className="mt-1.5 text-[13.5px] leading-[1.62] text-[var(--ink-muted)]">
                    {review.comment}
                  </p>

                  {/* Review Photos */}
                  {review.photos.length > 0 && (
                    <div className="flex flex-wrap gap-2.5 mt-3.5">
                      {review.photos.map((photoSrc, idx) => (
                        <button
                          key={`${review.id}-photo-${idx}`}
                          type="button"
                          onClick={() =>
                            onOpenPhoto(
                              photoSrc,
                              `Photo ${idx + 1} from ${review.authorName}'s review of ${propertyName}`
                            )
                          }
                          aria-label={`View review photo ${idx + 1} by ${review.authorName}`}
                          className="w-[74px] h-[74px] rounded-xl overflow-hidden bg-[#fbe7da]/50 transition-transform duration-200 hover:scale-105"
                        >
                          <img
                            src={photoSrc}
                            alt={`Guest photo by ${review.authorName}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Footer Action */}
                <div className="pt-3 border-t border-[var(--ink)]/8 flex items-center justify-between">
                  <button
                    type="button"
                    aria-pressed={isHelpful}
                    onClick={() => onToggleHelpful(review.id)}
                    className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium px-3 py-1 rounded-full transition-colors tabular-nums ${
                      isHelpful
                        ? "bg-[#fbe7da] text-[var(--ink)]"
                        : "text-[var(--ink-muted)] hover:bg-[#fdf0e7]"
                    }`}
                  >
                    <ThumbsUp size={13} strokeWidth={1.8} />
                    <span>
                      Helpful ({review.helpfulCount + (isHelpful ? 1 : 0)})
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
