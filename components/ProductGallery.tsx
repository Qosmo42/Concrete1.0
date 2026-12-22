"use client";

import { useState } from "react";

export default function ProductGallery({
  images,
  alt,
  badge,
}: {
  images: string[];
  alt: string;
  badge?: string;
}) {
  const [active, setActive] = useState(0);
  const current = images[active] ?? images[0];

  return (
    <div>
      <div className="detail-media">
        {badge && (
          <span
            className={`badge ${
              badge === "New" ? "new" : badge === "Bestseller" ? "bestseller" : ""
            }`}
          >
            {badge}
          </span>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={current} alt={alt} fetchPriority="high" decoding="async" />
      </div>
      {images.length > 1 && (
        <div className="detail-thumbs" role="group" aria-label="Product views">
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              className={`detail-thumb${i === active ? " active" : ""}`}
              onClick={() => setActive(i)}
              aria-label={`View photo ${i + 1}`}
              aria-pressed={i === active}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
