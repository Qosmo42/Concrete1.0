"use client";

import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { heroSlides } from "@/data/images";

/** Time each slide stays on screen (ms). The progress bar animation uses the same value. */
const INTERVAL = 3500;
const SWIPE_PX = 50;

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Home-page hero: a full-width photo slider (crossfade + slow zoom) with an animated caption,
 * segmented progress bar and prev / next / pause controls. The hero text is passed as children
 * so it stays server-rendered. Autoplay pauses on hover, keyboard focus and via the pause button,
 * and never runs when the visitor prefers reduced motion.
 */
export function HeroSlider({ children }: { children: ReactNode }) {
  const [index, setIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const total = heroSlides.length;
  const running = !userPaused && !hovered && !focused;
  const go = (i: number) => setIndex((i + total) % total);

  // The progress bar's CSS animation drives the timing: when it finishes, show the next slide.
  const onProgressEnd = () => {
    if (!prefersReducedMotion()) go(index + 1);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") touchStartX.current = e.clientX;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (touchStartX.current === null) return;
    const dx = e.clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) >= SWIPE_PX) go(index + (dx < 0 ? 1 : -1));
  };

  const slide = heroSlides[index];

  return (
    <section
      aria-labelledby="hero-title"
      aria-roledescription="carousel"
      className="relative isolate touch-pan-y overflow-hidden bg-navy text-white"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={() => setFocused(false)}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (touchStartX.current = null)}
    >
      {/* Photo layers: only the active one is visible; it crossfades in and slowly zooms. */}
      {heroSlides.map((s, i) => {
        const active = i === index;
        return (
          <div
            key={s.src}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${total}`}
            aria-hidden={!active}
            className={`absolute inset-0 -z-20 transition-opacity duration-[700ms] ease-in-out ${
              active ? "opacity-100" : "opacity-0"
            }`}
          >
            <Image
              src={s.src}
              alt={s.alt}
              fill
              preload={i === 0}
              sizes="100vw"
              quality={75}
              className="object-cover object-center"
              style={{
                transform: active ? undefined : "scale(1.06)",
                animation: active ? "hero-zoom 4.5s ease-out forwards" : undefined,
              }}
            />
          </div>
        );
      })}

      {children}

      {/* Caption + controls */}
      <div className="absolute inset-x-0 bottom-0 z-10 pb-5 sm:pb-8">
        <div className="container-x">
          <div className="max-w-xl sm:ml-auto sm:w-fit">
            <p
              key={index}
              aria-live={running ? "off" : "polite"}
              className="min-h-13 font-display text-base font-bold leading-snug text-white sm:w-0 sm:min-w-full sm:text-center sm:text-lg"
              style={{ animation: "hero-caption-in 450ms cubic-bezier(0.2, 0.8, 0.2, 1) both" }}
            >
              {slide.caption}
            </p>

            <div className="mt-3 flex items-center gap-3 sm:gap-4">
              <div className="flex items-center gap-1.5">
                {heroSlides.map((s, i) => (
                  <button
                    key={s.src}
                    type="button"
                    onClick={() => go(i)}
                    aria-label={`Show slide ${i + 1} of ${total}`}
                    aria-current={i === index}
                    className="group flex h-6 w-9 items-center sm:w-12"
                  >
                    <span className="relative block h-1 w-full overflow-hidden rounded-full bg-white/30 transition-colors group-hover:bg-white/50">
                      {i < index && <span className="absolute inset-0 bg-accent" />}
                      {i === index && (
                        <span
                          key={index}
                          className="absolute inset-0 origin-left bg-accent"
                          onAnimationEnd={(e) => e.target === e.currentTarget && onProgressEnd()}
                          style={{
                            animation: `hero-progress ${INTERVAL}ms linear forwards`,
                            animationPlayState: running ? "running" : "paused",
                          }}
                        />
                      )}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <ControlButton label="Previous slide" onClick={() => go(index - 1)}>
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </ControlButton>
                <ControlButton
                  label={userPaused ? "Play slideshow" : "Pause slideshow"}
                  onClick={() => setUserPaused((p) => !p)}
                >
                  {userPaused ? <Play className="h-3.5 w-3.5" aria-hidden /> : <Pause className="h-3.5 w-3.5" aria-hidden />}
                </ControlButton>
                <ControlButton label="Next slide" onClick={() => go(index + 1)}>
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </ControlButton>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ControlButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="grid h-8 w-8 place-items-center rounded-full border border-white/30 bg-navy/50 text-white backdrop-blur transition-colors hover:border-accent hover:bg-accent hover:text-navy"
    >
      {children}
    </button>
  );
}
