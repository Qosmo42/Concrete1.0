"use client";

import { Children, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import "./card-deck-carousel.css";

type CardDeckCarouselProps = {
  /** Setiap anak menjadi satu kartu. */
  children: ReactNode;
  ariaLabel: string;
};

/** Berhenti selama kartu disentuh, disorot, atau difokuskan. */
const AUTOPLAY_MS = 5000;
/** Kemiringan terbesar kartu di belakang, dalam derajat. */
const MAX_TILT = 9;
const SWAP_MS = 680;
/** Saat kartu berada di titik terluar, di samping tumpukan, jadi urutannya bisa bertukar tanpa terlihat. */
const SWAP_POINT = 0.45;
/** Jarak titik terluar, dibanding lebar kartu. Di bawah 1, kartu tampak melompat saat pindah ke belakang. */
const SWAP_DISTANCE = 1;

const wrap = (index: number, count: number) => ((index % count) + count) % count;

/** Kemiringan acak yang tetap untuk tiap kartu. */
const tiltFor = (index: number) => ((((index + 1) * 2654435761) >>> 0) / 2147483648 - 1) * MAX_TILT;

/** Mengikuti jari di awal, lalu makin berat sampai berhenti di `limit`. */
const resist = (distance: number, limit: number) => limit * Math.tanh(distance / limit);

/** Geseran mengganti kartu bila cukup jauh, atau pendek tetapi cepat (piksel per milidetik). */
const isSwipe = (dx: number, speed: number, width: number) =>
  Math.abs(dx) > width * 0.18 || (Math.abs(speed) > 0.55 && Math.abs(dx) > 24);

const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const pad2 = (value: number) => String(value).padStart(2, "0");

export default function CardDeckCarousel({ children, ariaLabel }: CardDeckCarouselProps) {
  const cards = Children.toArray(children);
  const count = cards.length;
  const [top, setTop] = useState(0);
  const [paused, setPaused] = useState(false);
  const deckRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; lastX: number; lastTime: number; speed: number } | null>(null);

  /**
   * Kartu keluar ke samping tumpukan, lalu masuk ke tempat barunya.
   * Kartu lain bergerak bersamaan lewat transisi CSS begitu `top` berubah.
   */
  const swap = (index: number, newTop: number, side: number, x = 0, y = 0) => {
    setTop(newTop);
    if (prefersReducedMotion()) return;
    const card = deckRef.current!.children[index];
    const leaving = index === top;
    const backOpacity = count > 4 ? 0 : 1;
    card.animate(
      [
        { translate: `${x}px ${y}px`, rotate: `${x * 0.04}deg`, opacity: leaving ? 1 : backOpacity, easing: "cubic-bezier(0.3, 0.5, 0.3, 1)" },
        { translate: `${side * deckRef.current!.offsetWidth * SWAP_DISTANCE}px ${y}px`, rotate: `${side * 7}deg`, opacity: 1, offset: SWAP_POINT, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
        { translate: "0px 0px", rotate: "0deg", opacity: leaving ? backOpacity : 1 },
      ],
      { id: "swap", duration: SWAP_MS },
    );
    const zIndex = leaving ? count + 1 : 0;
    card.animate({ zIndex: [zIndex, zIndex] }, SWAP_MS * SWAP_POINT);
  };

  const next = () => swap(top, wrap(top + 1, count), 1);

  const previous = () => {
    const index = wrap(top - 1, count);
    swap(index, index, -1);
  };

  useEffect(() => {
    if (paused || count < 2 || prefersReducedMotion()) return;
    const timer = setTimeout(next, AUTOPLAY_MS);
    return () => clearTimeout(timer);
  });

  const startDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (count < 2 || e.button !== 0) return;
    const card = e.currentTarget;
    card.setPointerCapture(e.pointerId);
    card.getAnimations().forEach((animation) => animation.id === "swap" && animation.finish());
    card.dataset.dragging = "";
    dragRef.current = { startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastTime: e.timeStamp, speed: 0 };
  };

  const dragOffset = (e: PointerEvent, drag: { startX: number; startY: number }) => {
    const limit = deckRef.current!.offsetWidth * 0.6;
    return { x: resist(e.clientX - drag.startX, limit), y: resist(e.clientY - drag.startY, limit / 4) };
  };

  // Posisi geser ditulis langsung ke elemen, agar React tidak merender ulang tumpukan di tiap gerakan jari.
  const moveDrag = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    drag.speed = 0.8 * ((e.clientX - drag.lastX) / Math.max(1, e.timeStamp - drag.lastTime)) + 0.2 * drag.speed;
    drag.lastX = e.clientX;
    drag.lastTime = e.timeStamp;
    const { x, y } = dragOffset(e, drag);
    e.currentTarget.style.translate = `${x}px ${y}px`;
    e.currentTarget.style.rotate = `${x * 0.04}deg`;
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    const card = e.currentTarget;
    delete card.dataset.dragging;
    card.style.translate = "";
    card.style.rotate = "";
    const distance = e.clientX - drag.startX;
    if (e.type === "pointerup" && isSwipe(distance, drag.speed, deckRef.current!.offsetWidth)) {
      const { x, y } = dragOffset(e, drag);
      swap(top, wrap(top + 1, count), Math.sign(distance), x, y);
    }
  };

  const handleKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") previous();
    else return;
    e.preventDefault();
  };

  return (
    <div
      className="deck"
      role="region"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      onKeyDown={handleKey}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div ref={deckRef} className="deck-cards">
        {cards.map((card, index) => {
          const depth = wrap(index - top, count);
          const level = Math.min(depth, 3);
          const isTop = depth === 0;
          const tilt = isTop ? 0 : tiltFor(index);
          return (
            <div
              key={index}
              className="deck-card"
              data-top={isTop}
              aria-hidden={!isTop}
              style={{
                transform: `translate(${level * Math.sign(tilt) * 16}px, ${level * -24}px) scale(${1 - level * 0.055}) rotate(${tilt.toFixed(2)}deg)`,
                zIndex: count - depth,
                opacity: depth <= 3 ? 1 : 0,
                "--shade": level * 0.07,
              } as CSSProperties}
              onPointerDown={isTop ? startDrag : undefined}
              onPointerMove={isTop ? moveDrag : undefined}
              onPointerUp={isTop ? endDrag : undefined}
              onPointerCancel={isTop ? endDrag : undefined}
            >
              {card}
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <div className="deck-controls">
          <button type="button" aria-label="Previous card" onClick={previous}>←</button>
          <button type="button" aria-label="Next card" onClick={next}>→</button>
          <span>{pad2(top + 1)} / {pad2(count)}</span>
        </div>
      )}
    </div>
  );
}
