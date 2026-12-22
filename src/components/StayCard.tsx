import { useState } from "react";
import { Heart, MapPin, Star } from "lucide-react";
import type { StayProperty } from "../data/properties";
import { formatCurrency, type CurrencyCode } from "../utils/booking";

interface StayCardProps {
  property: StayProperty;
  currency: CurrencyCode;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onOpen: (property: StayProperty, rect: DOMRect) => void;
  visible?: boolean;
  delayMs?: number;
}

export default function StayCard({
  property,
  currency,
  isFavorite,
  onToggleFavorite,
  onOpen,
  visible = true,
  delayMs = 0,
}: StayCardProps) {
  const [imgError, setImgError] = useState(false);
  const [popping, setPopping] = useState(false);
  const priceLabel = formatCurrency(property.price, currency);

  const handleHeartClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setPopping(false);
    requestAnimationFrame(() => setPopping(true));
    onToggleFavorite(property.id);
  };

  const handleCardClick = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    onOpen(property, rect);
  };

  return (
    <article
      className="stay-card group relative rounded-[12px] overflow-hidden select-none"
      style={{
        aspectRatio: "203 / 268",
        boxShadow: "0 12px 30px rgba(110, 60, 50, 0.16)",
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0px)" : "translateY(40px)",
        transition: `opacity 0.7s var(--out) ${delayMs}ms, transform 0.7s var(--out) ${delayMs}ms, box-shadow 0.4s var(--out)`,
      }}
    >
      {/* Main clickable card surface */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`View ${property.name} in ${property.area}, ${priceLabel} per day`}
        onClick={handleCardClick}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen(property, e.currentTarget.getBoundingClientRect());
          }
        }}
        className="w-full h-full relative transition-transform duration-500 ease-[var(--out)] group-hover:-translate-y-[6px]"
      >
        {/* Photo or fallback */}
        {!imgError ? (
          <img
            src={property.photo700}
            alt={`${property.name} in ${property.area}`}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-[1200ms] ease-[var(--out)] group-hover:scale-[1.07]"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#e7b9a2] via-[#c7958d] to-[#6e5159] flex items-center justify-center p-4 text-center">
            <span className="font-display text-white/90 text-xl">{property.name}</span>
          </div>
        )}

        {/* Bottom darkening gradient */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "linear-gradient(180deg, rgba(20, 14, 16, 0.08) 0%, rgba(20, 14, 16, 0) 40%, rgba(20, 14, 16, 0.55) 75%, rgba(20, 14, 16, 0.84) 100%)",
          }}
        />

        {/* Top-left price pill */}
        <div
          className="absolute top-3 left-3 px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold text-[var(--ink)] tabular-nums"
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.82)",
            backdropFilter: "blur(6px)",
            WebkitBackdropFilter: "blur(6px)",
          }}
        >
          <span>{priceLabel}</span>
          <span className="opacity-60 font-medium">/day</span>
        </div>

        {/* Bottom-left metadata */}
        <div className="absolute left-3.5 right-3.5 bottom-3.5 text-white">
          <h3 className="font-ui font-semibold text-[15.5px] leading-[1.2] tracking-[-0.01em]">
            {property.name}
          </h3>
          <p className="mt-1 flex items-center gap-1 text-[12px] text-white/88">
            <MapPin size={12} strokeWidth={1.8} className="shrink-0" />
            <span className="truncate">{property.area}</span>
          </p>
          <div className="mt-1.5 flex items-center gap-1.5">
            <div className="flex items-center gap-[2px]" aria-label="5 out of 5 stars">
              {[0, 1, 2, 3, 4].map((s) => (
                <Star
                  key={s}
                  size={11}
                  fill="var(--star-yellow)"
                  color="var(--star-yellow)"
                  strokeWidth={1}
                />
              ))}
            </div>
            <span className="text-[11.5px] font-medium text-white/90 tabular-nums">
              {property.rating}
            </span>
          </div>
        </div>
      </div>

      {/* Top-right heart button (outside card click surface) */}
      <button
        type="button"
        aria-label={
          isFavorite ? `Remove ${property.name} from favorites` : `Save ${property.name} to favorites`
        }
        aria-pressed={isFavorite}
        onClick={handleHeartClick}
        className={`absolute top-3 right-3 w-[30px] h-[30px] rounded-full bg-white flex items-center justify-center shadow-md transition-transform duration-200 hover:scale-110 ${
          popping ? "heart-pop" : ""
        }`}
        style={{ zIndex: 5 }}
      >
        <Heart
          size={15}
          strokeWidth={1.8}
          color={isFavorite ? "var(--heart-red)" : "var(--ink)"}
          fill={isFavorite ? "var(--heart-red)" : "none"}
        />
      </button>
    </article>
  );
}
