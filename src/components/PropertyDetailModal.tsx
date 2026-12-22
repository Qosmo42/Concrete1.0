import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Anchor,
  Award,
  BellRing,
  Check,
  ChevronRight,
  Film,
  Heart,
  Minus,
  Plus,
  Star,
  Tag,
  Wifi,
  Wine,
  X,
} from "lucide-react";
import {
  AMENITIES,
  HOST_AVATAR,
  INTERIOR_THUMBNAILS,
  REVIEWER_AVATARS,
  STAY_PROPERTIES,
  type StayProperty,
} from "../data/properties";
import {
  calculateDays,
  calculatePriceBreakdown,
  formatCurrency,
  parseDateInputValue,
  toDateKey,
  VALID_PROMO_CODE,
  type CurrencyCode,
} from "../utils/booking";
import {
  computeReviewSummary,
  createSeededReviews,
  type GuestReview,
} from "../utils/reviews";
import ReviewsSection from "./ReviewsSection";
import StayCard from "./StayCard";

export interface BookingRecord {
  propertyId: string;
  reference: string;
  checkInIso: string;
  checkOutIso: string;
  guests: number;
  days?: number;
  nights?: number;
  totalUsd: number;
  promoCode?: string;
}

interface PropertyDetailModalProps {
  property: StayProperty;
  currency: CurrencyCode;
  isFavorite: boolean;
  bookingRecord?: BookingRecord;
  checkIn: Date | null;
  checkOut: Date | null;
  adults: number;
  childrenCount: number;
  favorites: string[];
  flightLanded: boolean;
  onMeasureMainImage: (rect: DOMRect) => void;
  onClose: () => void;
  onToggleFavorite: (id: string) => void;
  onBook: (record: {
    propertyId: string;
    checkIn: Date;
    checkOut: Date;
    guests: number;
    days: number;
    totalUsd: number;
    promoCode?: string;
  }) => void;
  onCancelBooking: (propertyId: string) => void;
  onDatesChange: (checkIn: Date | null, checkOut: Date | null) => void;
  onGuestsChange: (adults: number, children: number) => void;
  onOpenSimilar: (property: StayProperty, rect: DOMRect) => void;
  userReviews: GuestReview[];
  helpfulReviewIds: string[];
  onAddReview: (
    review: Omit<GuestReview, "id" | "dateIso" | "helpfulCount" | "verifiedStay">
  ) => void;
  onToggleHelpful: (reviewId: string) => void;
}

const DEFAULT_CHECK_IN = new Date(2026, 11, 22);
const DEFAULT_CHECK_OUT = new Date(2026, 11, 27);

function AmenityIcon({ id }: { id: (typeof AMENITIES)[number]["id"] }) {
  const props = { size: 19, strokeWidth: 1.45, className: "text-[var(--ink)] shrink-0" };
  switch (id) {
    case "wifi":
      return <Wifi {...props} />;
    case "bar":
      return <Wine {...props} />;
    case "pier":
      return <Anchor {...props} />;
    case "superhost":
      return <Award {...props} />;
    case "cinema":
      return <Film {...props} />;
    case "room-service":
      return <BellRing {...props} />;
  }
}

export default function PropertyDetailModal({
  property,
  currency,
  isFavorite,
  bookingRecord,
  checkIn,
  checkOut,
  adults,
  childrenCount,
  favorites,
  flightLanded,
  onMeasureMainImage,
  onClose,
  onToggleFavorite,
  onBook,
  onCancelBooking,
  onDatesChange,
  onGuestsChange,
  onOpenSimilar,
  userReviews,
  helpfulReviewIds,
  onAddReview,
  onToggleHelpful,
}: PropertyDetailModalProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const mainImgRef = useRef<HTMLDivElement>(null);
  const [popping, setPopping] = useState(false);
  const [highResLoaded, setHighResLoaded] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<{ src: string; alt: string } | null>(null);
  const [openComposerSignal, setOpenComposerSignal] = useState(0);
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [promoError, setPromoError] = useState("");

  const effectiveIn = checkIn ?? DEFAULT_CHECK_IN;
  const effectiveOut = checkOut ?? DEFAULT_CHECK_OUT;
  const totalGuests = Math.max(1, adults + childrenCount);
  const days = calculateDays(effectiveIn, effectiveOut);
  const breakdown = calculatePriceBreakdown(property.price, days, appliedPromo);
  const isBooked = Boolean(bookingRecord);

  const propertyReviews = useMemo(() => {
    const seeded = createSeededReviews(
      property.id,
      property.name,
      REVIEWER_AVATARS.map((a) => a.src),
      INTERIOR_THUMBNAILS.map((t) => t.src)
    );
    const custom = userReviews.filter((r) => r.propertyId === property.id);
    return [...custom, ...seeded];
  }, [property.id, property.name, userReviews]);

  const reviewSummary = useMemo(
    () => computeReviewSummary(propertyReviews),
    [propertyReviews]
  );

  useLayoutEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    setHighResLoaded(false);
    setLightboxItem(null);
    setOpenComposerSignal(0);
    setPromoInput("");
    setAppliedPromo("");
    setPromoError("");
    if (mainImgRef.current) {
      onMeasureMainImage(mainImgRef.current.getBoundingClientRect());
    }
  }, [property.id, onMeasureMainImage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxItem !== null) {
          setLightboxItem(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxItem, onClose]);

  const similarProperties = STAY_PROPERTIES.filter((p) => p.id !== property.id).slice(0, 4);

  const galleryItems = [
    { src: property.photo1400, alt: property.name },
    ...INTERIOR_THUMBNAILS,
  ];

  const handleHeart = () => {
    setPopping(false);
    requestAnimationFrame(() => setPopping(true));
    onToggleFavorite(property.id);
  };

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = promoInput.trim().toUpperCase();
    if (!cleaned) {
      setAppliedPromo("");
      setPromoError("");
      return;
    }
    if (cleaned === VALID_PROMO_CODE) {
      setAppliedPromo(cleaned);
      setPromoError("");
    } else {
      setAppliedPromo("");
      setPromoError(`Invalid code. Try ${VALID_PROMO_CODE} for 10% off.`);
    }
  };

  return (
    <div
      ref={scrollRef}
      role="dialog"
      aria-modal="true"
      aria-label={property.name}
      className="detail-scroll fixed inset-0 bg-white overflow-y-auto overflow-x-hidden"
      style={{
        zIndex: 60,
        animation: "fadeInDetail 0.55s var(--ease) both",
      }}
    >
      <style>{`
        @keyframes fadeInDetail {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}</style>

      {/* Top peach band seated cleanly below host line and above About heading */}
      <div
        aria-hidden="true"
        className="w-full absolute top-0 left-0 right-0 pointer-events-none"
        style={{
          height: "240px",
          backgroundColor: "#f7d9c6",
          zIndex: 0,
        }}
      />

      <div
        className="relative pt-[98px] pb-20"
        style={{
          paddingInline: "clamp(20px, 9.5vw, 170px)",
          zIndex: 1,
        }}
      >
        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="detail-rise flex flex-wrap items-center gap-1.5 text-[12.5px] text-[var(--ink-muted)] mb-7"
          style={{ animationDelay: "250ms" }}
        >
          <button
            type="button"
            onClick={onClose}
            className="hover:text-[var(--ink)] transition-colors font-medium"
          >
            Home
          </button>
          <ChevronRight size={12} className="opacity-60" />
          <span>Type of places to stay</span>
          <ChevronRight size={12} className="opacity-60" />
          <span>{property.category}s</span>
          <ChevronRight size={12} className="opacity-60" />
          <span className="text-[var(--ink-light)]">
            {property.name}, {property.area}
          </span>
        </nav>

        {/* Main 2-column layout (1.18fr / 1fr) */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.18fr_1fr] gap-10 lg:gap-12 items-start">
          {/* Left Column: Main Photo + 3 Interior Thumbnails */}
          <div>
            <div
              ref={mainImgRef}
              className="relative w-full rounded-[10px] overflow-hidden bg-[#f7d9c6]/40"
              style={{
                aspectRatio: "512 / 445",
                visibility: flightLanded ? "visible" : "hidden",
              }}
            >
              <img
                src={property.photo700}
                alt={property.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <img
                src={property.photo1400}
                alt={property.name}
                referrerPolicy="no-referrer"
                onLoad={() => setHighResLoaded(true)}
                className="absolute inset-0 w-full h-full object-cover transition-opacity duration-500"
                style={{ opacity: highResLoaded ? 1 : 0 }}
              />

              <button
                type="button"
                aria-label={isFavorite ? "Remove from favorites" : "Save to favorites"}
                aria-pressed={isFavorite}
                onClick={handleHeart}
                className={`absolute top-4 right-4 w-[38px] h-[38px] rounded-full bg-white flex items-center justify-center shadow-md transition-transform duration-200 hover:scale-110 ${
                  popping ? "heart-pop" : ""
                }`}
              >
                <Heart
                  size={18}
                  strokeWidth={1.8}
                  color={isFavorite ? "var(--heart-red)" : "var(--ink)"}
                  fill={isFavorite ? "var(--heart-red)" : "none"}
                />
              </button>
            </div>

            <div
              className="detail-rise grid grid-cols-3 gap-[16px] mt-[16px]"
              style={{ animationDelay: "320ms" }}
            >
              {INTERIOR_THUMBNAILS.map((thumb, idx) => (
                <button
                  key={thumb.src}
                  type="button"
                  onClick={() => setLightboxItem(galleryItems[idx + 1])}
                  aria-label={idx === 2 ? "View all 9 more interior photos" : thumb.alt}
                  className="group relative aspect-square rounded-[10px] overflow-hidden bg-[#fbe7da] transition-transform duration-300 hover:-translate-y-1 hover:shadow-lg"
                >
                  <img
                    src={thumb.src}
                    alt={thumb.alt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  {idx === 2 && (
                    <span className="absolute inset-0 bg-black/48 flex items-center justify-center text-white text-[22px] font-medium tracking-wide">
                      +9
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Right Column: Info, Booking Card, Ratings, Amenities */}
          <div className="flex flex-col">
            <div className="detail-rise" style={{ animationDelay: "300ms" }}>
              <h1
                className="font-display text-[var(--ink)] leading-[1.1]"
                style={{ fontSize: "clamp(32px, 3vw, 40px)" }}
              >
                {property.name}
              </h1>

              <div className="mt-3 flex items-center gap-2 text-[13.5px] text-[var(--ink-muted)]">
                <span>Hosted by</span>
                <img
                  src={HOST_AVATAR}
                  alt={property.hostName}
                  className="w-[20px] h-[20px] rounded-full object-cover"
                />
                <span className="font-semibold text-[var(--ink)]">{property.hostName}</span>
              </div>
            </div>

            {/* About section */}
            <div className="detail-rise mt-6" style={{ animationDelay: "370ms" }}>
              <h2 className="font-display text-[21px] text-[var(--ink)] mb-2">
                About {property.name}
              </h2>
              <p className="text-[14.5px] leading-[1.68] text-[var(--ink-muted)]">
                {property.about}
              </p>
            </div>

            {/* Booking Card with INR Breakdown, Editable Dates, & Promo Code */}
            <div
              className="detail-rise mt-7 bg-white rounded-[18px] p-6"
              style={{
                animationDelay: "440ms",
                boxShadow: "0 16px 48px rgba(100, 60, 50, 0.12)",
                border: "1px solid rgba(29, 26, 28, 0.05)",
              }}
            >
              <div className="flex items-baseline justify-between mb-4">
                <div className="tabular-nums">
                  <span className="text-[26px] font-semibold text-[var(--ink)]">
                    {formatCurrency(property.price, currency)}
                  </span>
                  <span className="text-[14px] text-[var(--ink-light)] ml-1">/day</span>
                </div>
                <span className="text-[12.5px] text-[var(--ink-light)]">
                  {currency === "INR" ? "Includes GST breakdown" : "Converted from INR"}
                </span>
              </div>

              {/* Editable Check In / Check Out */}
              <div className="grid grid-cols-2 rounded-[12px] bg-[#f4f2f2] divide-x divide-[#e2dede] overflow-hidden mb-3.5">
                <label className="px-3.5 py-2.5 block">
                  <span className="block text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-light)]">
                    Check In
                  </span>
                  <input
                    type="date"
                    aria-label="Check in date"
                    value={toDateKey(effectiveIn)}
                    min="2026-12-01"
                    onChange={(e) => {
                      const d = parseDateInputValue(e.target.value);
                      if (!d) return;
                      if (d >= effectiveOut) {
                        const nextOut = new Date(d);
                        nextOut.setDate(nextOut.getDate() + 1);
                        onDatesChange(d, nextOut);
                      } else {
                        onDatesChange(d, effectiveOut);
                      }
                    }}
                    className="mt-0.5 w-full bg-transparent text-[13.5px] font-medium text-[var(--ink)] tabular-nums focus:outline-none"
                  />
                </label>
                <label className="px-3.5 py-2.5 block">
                  <span className="block text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-light)]">
                    Check Out
                  </span>
                  <input
                    type="date"
                    aria-label="Check out date"
                    value={toDateKey(effectiveOut)}
                    min={toDateKey(new Date(effectiveIn.getTime() + 86400000))}
                    onChange={(e) => {
                      const d = parseDateInputValue(e.target.value);
                      if (!d || d <= effectiveIn) return;
                      onDatesChange(effectiveIn, d);
                    }}
                    className="mt-0.5 w-full bg-transparent text-[13.5px] font-medium text-[var(--ink)] tabular-nums focus:outline-none"
                  />
                </label>
              </div>

              {/* Guests row with steppers */}
              <div className="flex items-center justify-between py-2.5 px-3.5 rounded-[12px] bg-[#f4f2f2] mb-4">
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-light)]">
                    Guests
                  </p>
                  <p className="text-[13.5px] font-medium text-[var(--ink)] tabular-nums">
                    {totalGuests} {totalGuests === 1 ? "guest" : "guests"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Decrease detail guests"
                    disabled={totalGuests <= 1}
                    onClick={() => {
                      if (childrenCount > 0) {
                        onGuestsChange(adults, childrenCount - 1);
                      } else if (adults > 1) {
                        onGuestsChange(adults - 1, childrenCount);
                      }
                    }}
                    className="w-8 h-8 rounded-full bg-white border border-[var(--ink)]/15 flex items-center justify-center disabled:opacity-35 hover:border-[var(--ink)] transition-colors"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="w-5 text-center text-[14px] font-semibold tabular-nums">
                    {totalGuests}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase detail guests"
                    onClick={() => onGuestsChange(Math.max(1, adults) + 1, childrenCount)}
                    className="w-8 h-8 rounded-full bg-white border border-[var(--ink)]/15 flex items-center justify-center hover:border-[var(--ink)] transition-colors"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              {/* Promo Code */}
              <form onSubmit={handleApplyPromo} className="flex gap-2 mb-4">
                <div className="relative flex-1">
                  <Tag
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-light)] pointer-events-none"
                  />
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder={`Promo code (${VALID_PROMO_CODE})`}
                    aria-label="Promo code"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#f4f2f2] text-[13px] text-[var(--ink)] placeholder:text-[var(--ink-light)] focus:outline-none focus:ring-1 focus:ring-[var(--ink)]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-[13px] font-medium bg-[var(--ink)] text-white hover:opacity-90 transition-opacity shrink-0"
                >
                  Apply
                </button>
              </form>
              {promoError && (
                <p className="-mt-2.5 mb-3 text-[12px] text-[#b42318]">{promoError}</p>
              )}
              {appliedPromo && (
                <p className="-mt-2.5 mb-3 text-[12px] text-[#1f8f54] font-medium">
                  {appliedPromo} applied — extra 10% off your stay!
                </p>
              )}

              {/* Itemized Price Breakdown */}
              <div className="space-y-2 text-[13.5px] text-[var(--ink-muted)] pb-4 mb-4 border-b border-[var(--ink)]/10 tabular-nums">
                <div className="flex items-center justify-between">
                  <span>
                    {formatCurrency(property.price, currency)} × {breakdown.days}{" "}
                    {breakdown.days === 1 ? "day" : "days"}
                  </span>
                  <span>{formatCurrency(breakdown.baseSubtotalUsd, currency)}</span>
                </div>

                {breakdown.longStayDiscountUsd > 0 && (
                  <div className="flex items-center justify-between text-[#1f8f54]">
                    <span>5+ days stay discount (8%)</span>
                    <span>−{formatCurrency(breakdown.longStayDiscountUsd, currency)}</span>
                  </div>
                )}

                {breakdown.promoDiscountUsd > 0 && (
                  <div className="flex items-center justify-between text-[#1f8f54]">
                    <span>Promo {appliedPromo} (10%)</span>
                    <span>−{formatCurrency(breakdown.promoDiscountUsd, currency)}</span>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <span>Cleaning &amp; ferry transfer</span>
                  <span>{formatCurrency(breakdown.cleaningFeeUsd, currency)}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span>Taxes &amp; GST (12%)</span>
                  <span>{formatCurrency(breakdown.taxUsd, currency)}</span>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-[var(--ink)]/8 text-[15.5px] font-semibold text-[var(--ink)]">
                  <span>Total ({currency})</span>
                  <span>{formatCurrency(breakdown.totalUsd, currency)}</span>
                </div>
              </div>

              {/* Orange Book Now pill -> turns green "Booked ✓" */}
              <button
                type="button"
                onClick={() => {
                  if (!isBooked) {
                    onBook({
                      propertyId: property.id,
                      checkIn: effectiveIn,
                      checkOut: effectiveOut,
                      guests: totalGuests,
                      days: breakdown.days,
                      totalUsd: breakdown.totalUsd,
                      promoCode: appliedPromo || undefined,
                    });
                  }
                }}
                className="w-full py-3.5 rounded-full text-white text-[15px] font-semibold tracking-[0.01em] transition-all duration-300 flex items-center justify-center gap-2 hover:brightness-105 active:scale-[0.99]"
                style={{
                  backgroundColor: isBooked ? "#1f8f54" : "var(--orange)",
                  boxShadow: isBooked
                    ? "0 10px 24px rgba(31, 143, 84, 0.25)"
                    : "0 10px 24px rgba(243, 148, 25, 0.3)",
                }}
              >
                {isBooked ? (
                  <>
                    <span>Booked</span>
                    <Check size={18} strokeWidth={2.5} />
                  </>
                ) : (
                  `Book Now · ${formatCurrency(breakdown.totalUsd, currency)}`
                )}
              </button>

              {bookingRecord && (
                <div className="mt-3.5 flex items-center justify-between gap-2 text-[12.5px] px-3 py-2 rounded-xl bg-[#eef8f2] text-[#186b40]">
                  <span className="tabular-nums">
                    Confirmed · Ref <strong>{bookingRecord.reference}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => onCancelBooking(property.id)}
                    className="underline font-medium hover:text-[#b42318] transition-colors shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            {/* Rating row between hairlines */}
            <div
              className="detail-rise mt-7 py-5 border-y border-[var(--ink)]/10 flex flex-wrap items-center justify-between gap-4"
              style={{ animationDelay: "510ms" }}
            >
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[22px] font-semibold text-[var(--ink)] tabular-nums">
                    {reviewSummary.average.toFixed(1)}
                  </span>
                  <span className="text-[13px] text-[var(--ink-light)] tabular-nums">
                    ({reviewSummary.count} {reviewSummary.count === 1 ? "review" : "reviews"})
                  </span>
                </div>
                <div className="flex items-center gap-1 mt-1" aria-label="Guest rating stars">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      size={12}
                      fill={s <= Math.round(reviewSummary.average) ? "var(--heart-red)" : "none"}
                      color={s <= Math.round(reviewSummary.average) ? "var(--heart-red)" : "#c9bcc0"}
                      strokeWidth={1.2}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="flex items-center -space-x-2.5">
                  {REVIEWER_AVATARS.map((av) => (
                    <img
                      key={av.src}
                      src={av.src}
                      alt={av.alt}
                      className="w-[38px] h-[38px] rounded-full object-cover border-2 border-white shadow-sm"
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setOpenComposerSignal((n) => n + 1)}
                  className="px-4 py-1.5 rounded-full text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--ink)] hover:text-white transition-colors whitespace-nowrap"
                  style={{ border: "1.3px solid var(--ink)" }}
                >
                  Rate Now
                </button>
              </div>
            </div>

            {/* Amenities 3 x 2 grid */}
            <div className="detail-rise mt-7" style={{ animationDelay: "580ms" }}>
              <h2 className="font-display text-[21px] text-[var(--ink)] mb-4">Amenities</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-4">
                {AMENITIES.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-2.5 text-[14px] text-[var(--ink-muted)]"
                  >
                    <AmenityIcon id={item.id} />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Guest Reviews & Ratings */}
        <ReviewsSection
          propertyId={property.id}
          propertyName={property.name}
          reviews={propertyReviews}
          isVerifiedGuest={isBooked}
          helpfulIds={helpfulReviewIds}
          onAddReview={onAddReview}
          onToggleHelpful={onToggleHelpful}
          onOpenPhoto={(src, alt) => setLightboxItem({ src, alt })}
          openComposerSignal={openComposerSignal}
        />

        {/* Similar Places to Stay */}
        <section
          aria-labelledby="similar-stays-heading"
          className="detail-rise mt-16"
          style={{ animationDelay: "650ms" }}
        >
          <h2
            id="similar-stays-heading"
            className="font-display text-[var(--ink)] mb-7"
            style={{ fontSize: "clamp(24px, 2.2vw, 32px)" }}
          >
            Similar Places to Stay
          </h2>
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
            style={{ gap: "clamp(14px, 2.2vw, 30px)" }}
          >
            {similarProperties.map((sim) => (
              <StayCard
                key={sim.id}
                property={sim}
                currency={currency}
                isFavorite={favorites.includes(sim.id)}
                onToggleFavorite={onToggleFavorite}
                onOpen={onOpenSimilar}
                visible={true}
              />
            ))}
          </div>
        </section>
      </div>

      {/* Photo Lightbox (interior thumbnails & guest review photos) */}
      {lightboxItem !== null && (
        <div
          role="dialog"
          aria-label="Photo preview"
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center p-6"
          style={{ zIndex: 110 }}
        >
          <button
            type="button"
            aria-label="Close photo preview"
            onClick={() => setLightboxItem(null)}
            className="absolute top-6 right-6 w-11 h-11 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 transition-colors"
          >
            <X size={22} />
          </button>
          <img
            src={lightboxItem.src}
            alt={lightboxItem.alt}
            onClick={(e) => e.stopPropagation()}
            className="max-w-[90vw] max-h-[82vh] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
