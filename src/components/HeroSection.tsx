import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CLOUD_IMAGE_URL, HERO_SLIDES, RAIL_THUMBNAILS } from "../data/properties";
import { clamp, computeRailGeometry, computeWipeState } from "../utils/booking";
import type { ReactNode } from "react";

interface HeroSectionProps {
  activeSlide: number;
  onChangeSlide: (index: number) => void;
  scrollY: number;
  searchBarSlot: ReactNode;
}

const WIPE_DURATION_MS = 1250;
const AUTO_ADVANCE_MS = 5200;

export default function HeroSection({
  activeSlide,
  onChangeSlide,
  scrollY,
  searchBarSlot,
}: HeroSectionProps) {
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1440,
    h: typeof window !== "undefined" ? window.innerHeight : 900,
  }));

  // Intro animation flags
  const [titlesReady, setTitlesReady] = useState(false);
  const [thumbsReady, setThumbsReady] = useState(false);
  const [ringsReady, setRingsReady] = useState(false);
  const [captionVisible, setCaptionVisible] = useState(false);
  const [connectorVisible, setConnectorVisible] = useState(false);

  // Transition state
  const [displayedSlide, setDisplayedSlide] = useState(activeSlide);
  const [captionSlideIndex, setCaptionSlideIndex] = useState(activeSlide);
  const [incomingSlide, setIncomingSlide] = useState<number | null>(null);
  const [wipeProgress, setWipeProgress] = useState(0); // 0..1 linear t
  const wipeRafRef = useRef<number | null>(null);
  const captionTimerRef = useRef<number | null>(null);
  const autoTimerRef = useRef<number | null>(null);
  const wipeStartRef = useRef<number>(0);

  // Ken Burns & pointer parallax
  const [kenBurnsScale, setKenBurnsScale] = useState(0);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const liveStartRef = useRef<number>(performance.now());
  const kbRafRef = useRef<number | null>(null);

  // Keep viewport synced
  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Intro sequence on mount
  useEffect(() => {
    const t1 = window.setTimeout(() => setTitlesReady(true), 250);
    const t2 = window.setTimeout(() => setThumbsReady(true), 350);
    const t3 = window.setTimeout(() => setRingsReady(true), 450);
    const t4 = window.setTimeout(() => {
      setConnectorVisible(true);
      setCaptionVisible(true);
    }, 900);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, []);

  // Start a misty right-to-left wipe when activeSlide changes
  const startTransitionTo = useCallback(
    (nextIndex: number) => {
      if (nextIndex === displayedSlide && incomingSlide === null) return;
      if (wipeRafRef.current) cancelAnimationFrame(wipeRafRef.current);
      if (captionTimerRef.current) clearTimeout(captionTimerRef.current);

      setIncomingSlide(nextIndex);
      setWipeProgress(0);
      setConnectorVisible(false);
      setCaptionVisible(false);
      wipeStartRef.current = performance.now();

      const tick = (now: number) => {
        const t = clamp((now - wipeStartRef.current) / WIPE_DURATION_MS, 0, 1);
        setWipeProgress(t);
        if (t < 1) {
          wipeRafRef.current = requestAnimationFrame(tick);
        } else {
          setDisplayedSlide(nextIndex);
          setIncomingSlide(null);
          setWipeProgress(0);
          liveStartRef.current = performance.now();
          setKenBurnsScale(0);
          wipeRafRef.current = null;
        }
      };

      wipeRafRef.current = requestAnimationFrame(tick);

      captionTimerRef.current = window.setTimeout(() => {
        setCaptionSlideIndex(nextIndex);
        setConnectorVisible(true);
        setCaptionVisible(true);
      }, 650);
    },
    [displayedSlide, incomingSlide]
  );

  // Sync external activeSlide prop changes
  useEffect(() => {
    if (activeSlide !== (incomingSlide ?? displayedSlide)) {
      startTransitionTo(activeSlide);
    }
  }, [activeSlide, displayedSlide, incomingSlide, startTransitionTo]);

  // Auto-advance every 5.2s
  useEffect(() => {
    if (autoTimerRef.current) clearTimeout(autoTimerRef.current);
    autoTimerRef.current = window.setTimeout(() => {
      const next = (activeSlide + 1) % HERO_SLIDES.length;
      onChangeSlide(next);
    }, AUTO_ADVANCE_MS);
    return () => {
      if (autoTimerRef.current) clearTimeout(autoTimerRef.current);
    };
  }, [activeSlide, onChangeSlide]);

  // Slow Ken Burns after wipe completes (0.0035/s up to 12s)
  useEffect(() => {
    if (incomingSlide !== null) {
      if (kbRafRef.current) cancelAnimationFrame(kbRafRef.current);
      return;
    }
    const tick = (now: number) => {
      const elapsedSec = Math.min(12, (now - liveStartRef.current) / 1000);
      setKenBurnsScale(elapsedSec * 0.0035);
      if (elapsedSec < 12) {
        kbRafRef.current = requestAnimationFrame(tick);
      }
    };
    kbRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (kbRafRef.current) cancelAnimationFrame(kbRafRef.current);
    };
  }, [displayedSlide, incomingSlide]);

  // Cleanup RAFs on unmount
  useEffect(() => {
    return () => {
      if (wipeRafRef.current) cancelAnimationFrame(wipeRafRef.current);
      if (kbRafRef.current) cancelAnimationFrame(kbRafRef.current);
      if (captionTimerRef.current) clearTimeout(captionTimerRef.current);
      if (autoTimerRef.current) clearTimeout(autoTimerRef.current);
    };
  }, []);

  // Pointer parallax (±0.6% X, ±0.5% Y)
  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const nx = e.clientX / Math.max(1, viewport.w) - 0.5;
    const ny = e.clientY / Math.max(1, viewport.h) - 0.5;
    setParallax({
      x: -nx * 1.2,
      y: -ny * 1.0,
    });
  };

  const wipe = useMemo(
    () => (incomingSlide !== null ? computeWipeState(wipeProgress) : null),
    [incomingSlide, wipeProgress]
  );

  // Target slide for rail layout (updates immediately on wipe start)
  const targetSlideIndex = incomingSlide ?? displayedSlide;
  const targetSlide = HERO_SLIDES[targetSlideIndex];
  const captionSlide = HERO_SLIDES[captionSlideIndex];
  const rail = useMemo(
    () => computeRailGeometry(viewport.w, viewport.h, targetSlide.thumbnailIndex),
    [viewport.w, viewport.h, targetSlide.thumbnailIndex]
  );

  const heroHeight = Math.max(680, viewport.h);
  const topCloudOpacity = clamp(scrollY / (0.45 * viewport.h), 0, 1);
  const railOpacity = clamp(1 - scrollY / (0.5 * viewport.h), 0, 1);
  const bottomCloudScale = 1 + 0.35 * (scrollY / Math.max(1, viewport.h));
  const isMobile = viewport.w < 768;

  const renderSlide = (slideIdx: number, isIncomingLayer: boolean) => {
    const slide = HERO_SLIDES[slideIdx];
    const isTransitioning = incomingSlide !== null && wipe !== null;

    let photoTransform = `translate3d(${parallax.x}%, ${parallax.y}%, 0) scale(${1.04 + kenBurnsScale})`;
    let maskStyle: React.CSSProperties = {};

    if (isTransitioning && wipe) {
      if (isIncomingLayer) {
        photoTransform = `translate3d(${wipe.incomingShiftXPct}%, 0%, 0) scale(${wipe.incomingScale})`;
        const maskGrad = `linear-gradient(to left, rgba(0,0,0,1) 0%, rgba(0,0,0,1) ${wipe.opaqueStopPct}%, rgba(0,0,0,0.6) ${wipe.midStopPct}%, rgba(0,0,0,0) ${wipe.transparentStopPct}%)`;
        maskStyle = {
          WebkitMaskImage: maskGrad,
          maskImage: maskGrad,
        };
      } else {
        photoTransform = `translate3d(${wipe.outgoingShiftXPct}%, 0%, 0) scale(${wipe.outgoingScale})`;
      }
    }

    let wordCounter = 0;

    return (
      <div
        key={`${slideIdx}-${isIncomingLayer ? "in" : "out"}`}
        aria-hidden={isIncomingLayer ? false : incomingSlide !== null}
        className="absolute inset-0 overflow-hidden"
        style={{
          zIndex: isIncomingLayer ? 4 : 2,
          ...maskStyle,
        }}
      >
        {/* Photo layer inset -3% */}
        <div
          className="absolute bg-cover bg-no-repeat"
          style={{
            inset: "-3%",
            backgroundImage: `url("${slide.photo}")`,
            backgroundPosition: slide.photoPosition,
            transform: photoTransform,
            transition: isTransitioning ? "none" : "transform 0.35s ease-out",
            willChange: "transform",
          }}
        />

        {/* Mauve top tint behind nav */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "linear-gradient(180deg, rgba(84, 64, 74, 0.42) 0%, rgba(84, 64, 74, 0.08) 26%, transparent 46%)",
          }}
        />

        {/* Giant frosted gradient-faded title inside the slide */}
        <div
          className="absolute pointer-events-none select-none"
          style={{
            left: isMobile ? "20px" : slide.titleLeft,
            top: isMobile ? "calc(74px + 6vh)" : slide.titleTop,
            fontSize: isMobile
              ? slide.titleLines.length === 1
                ? "11.2vw"
                : "13vw"
              : slideIdx === 0
                ? "7.35vw"
                : slide.titleSize,
            lineHeight: slide.titleLineHeight,
            fontFamily: "var(--font-ui)",
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: slideIdx === 0 ? "-0.03em" : "-0.02em",
            whiteSpace: isMobile ? "normal" : "nowrap",
            maxWidth: isMobile ? "92vw" : "none",
          }}
        >
          {slide.titleLines.map((line, li) => (
            <div key={li} className="overflow-hidden pb-[0.06em]">
              <div className={`flex flex-wrap ${slideIdx === 0 ? "gap-x-[0.16em]" : "gap-x-[0.22em]"}`}>
                {line.map((word, wi) => {
                  const delay = wordCounter * 90;
                  wordCounter++;
                  const showWord = titlesReady || isIncomingLayer || incomingSlide !== null;
                  return (
                    <span key={wi} className="inline-block overflow-hidden">
                      <span
                        className="hero-title-word"
                        style={{
                          transform: showWord ? "translateY(0%)" : "translateY(105%)",
                          transition: `transform 1.15s var(--out) ${isIncomingLayer ? 0 : delay}ms`,
                        }}
                      >
                        {word}
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <section
      id="hero"
      aria-label="Welcome to Bangkok"
      onPointerMove={handlePointerMove}
      className="relative w-full overflow-hidden isolate"
      style={{
        height: "100vh",
        minHeight: "680px",
        backgroundColor: "#54404a",
        clipPath: "inset(0)",
      }}
    >
      {/* Slide Stack (lags on scroll: +0.42 * scrollY) */}
      <div
        className="absolute inset-0"
        style={{
          transform: `translate3d(0, ${scrollY * 0.42}px, 0)`,
          willChange: "transform",
        }}
      >
        {renderSlide(displayedSlide, false)}
        {incomingSlide !== null && renderSlide(incomingSlide, true)}

        {/* Soft misty blush-white band riding along the wipe edge */}
        {incomingSlide !== null && wipe && (
          <div
            aria-hidden="true"
            className="absolute top-[-10%] bottom-[-10%] pointer-events-none"
            style={{
              zIndex: 5,
              width: "34vw",
              left: `${wipe.mistLeftPct}%`,
              opacity: wipe.mistOpacity,
              background:
                "radial-gradient(ellipse at center, rgba(255, 236, 226, 0.78) 0%, rgba(255, 236, 226, 0.32) 45%, rgba(255, 236, 226, 0) 76%)",
              filter: "blur(10px)",
              willChange: "left, opacity",
            }}
          />
        )}
      </div>

      {/* Bottom Cloud Bank (screen-blended, rises & swells on scroll) */}
      <div
        aria-hidden="true"
        className="absolute pointer-events-none"
        style={{
          zIndex: 7,
          left: "-4%",
          right: "-4%",
          bottom: "-6%",
          height: "78%",
          mixBlendMode: "screen",
          transform: `translate3d(0, ${-scrollY * 0.38}px, 0) scale(${bottomCloudScale})`,
          transformOrigin: "center bottom",
          willChange: "transform",
        }}
      >
        <div
          className="cloud-back absolute inset-0 bg-cover bg-no-repeat"
          style={{
            backgroundImage: `url("${CLOUD_IMAGE_URL}")`,
            backgroundPosition: "center bottom",
          }}
        />
        <div
          className="cloud-front absolute inset-0 bg-cover bg-no-repeat"
          style={{
            backgroundImage: `url("${CLOUD_IMAGE_URL}")`,
            backgroundPosition: "center bottom",
          }}
        />
      </div>

      {/* Top Flipped Cloud Layer (fades in & moves up on scroll) */}
      <div
        aria-hidden="true"
        className="cloud-top absolute left-[-4%] right-[-4%] pointer-events-none"
        style={{
          zIndex: 8,
          top: "-30%",
          height: "80%",
          mixBlendMode: "screen",
          opacity: topCloudOpacity,
          transform: `translate3d(0, ${-scrollY * 0.25}px, 0) scaleY(-1)`,
          backgroundImage: `url("${CLOUD_IMAGE_URL}")`,
          backgroundSize: "cover",
          backgroundPosition: "center bottom",
        }}
      />

      {/* Bottom Peach Fade (melts hero into solid #f7d9c6 page) */}
      <div
        aria-hidden="true"
        className="absolute left-0 right-0 bottom-0 pointer-events-none"
        style={{
          zIndex: 10,
          height: "46%",
          background:
            "linear-gradient(180deg, rgba(247, 217, 198, 0) 0%, rgba(247, 217, 198, 0.45) 45%, rgba(247, 217, 198, 0.92) 80%, #f7d9c6 94%, #f7d9c6 100%)",
        }}
      />

      {/* Right Rail: Concentric Rings, Thumbnails, Connector & Caption (desktop & tablet) */}
      {!isMobile && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            zIndex: 12,
            transform: `translate3d(0, ${scrollY * 0.2}px, 0)`,
            opacity: railOpacity,
            willChange: "transform, opacity",
          }}
        >
          {/* Inner Concentric Ring */}
          <div
            aria-hidden="true"
            className="absolute rounded-full pointer-events-none"
            style={{
              width: `${rail.innerRingRadius * 2}px`,
              height: `${rail.innerRingRadius * 2}px`,
              left: `${rail.centerX - rail.innerRingRadius}px`,
              top: `${rail.activeCenterY - rail.innerRingRadius}px`,
              border: "1.6px solid rgba(255, 255, 255, 0.5)",
              opacity: ringsReady ? 1 : 0,
              transition:
                "top 0.9s var(--ease), left 0.9s var(--ease), width 0.9s var(--ease), height 0.9s var(--ease), opacity 0.9s var(--out)",
            }}
          />

          {/* Outer Concentric Ring */}
          <div
            aria-hidden="true"
            className="absolute rounded-full pointer-events-none"
            style={{
              width: `${rail.outerRingRadius * 2}px`,
              height: `${rail.outerRingRadius * 2}px`,
              left: `${rail.centerX - rail.outerRingRadius}px`,
              top: `${rail.activeCenterY - rail.outerRingRadius}px`,
              border: "1.6px solid rgba(255, 255, 255, 0.5)",
              opacity: ringsReady ? 1 : 0,
              transition:
                "top 0.9s var(--ease), left 0.9s var(--ease), width 0.9s var(--ease), height 0.9s var(--ease), opacity 1.1s var(--out)",
            }}
          />

          {/* Vertical Thumbnail Column */}
          {RAIL_THUMBNAILS.map((thumb, i) => {
            const geom = rail.items[i];
            const isActive = geom.active;
            return (
              <button
                key={thumb.id}
                type="button"
                aria-label={thumb.label}
                aria-pressed={isActive}
                onClick={() => onChangeSlide(thumb.slideIndex)}
                className="group absolute rounded-full pointer-events-auto p-0 focus-visible:outline-white"
                style={{
                  top: `${geom.top}px`,
                  left: `${geom.left}px`,
                  width: `${geom.size}px`,
                  height: `${geom.size}px`,
                  transform: thumbsReady ? "scale(1)" : "scale(0)",
                  transition: `top 0.9s var(--ease), left 0.9s var(--ease), width 0.9s var(--ease), height 0.9s var(--ease), transform 0.65s var(--out) ${thumbsReady ? 0 : 140 * i}ms`,
                  zIndex: isActive ? 3 : 2,
                }}
              >
                {/* Halo ring 9px outside active thumbnail */}
                <span
                  aria-hidden="true"
                  className="absolute rounded-full pointer-events-none"
                  style={{
                    inset: "-9px",
                    border: "1.6px solid rgba(255, 255, 255, 0.55)",
                    opacity: isActive ? 1 : 0,
                    transform: isActive ? "scale(1)" : "scale(0.85)",
                    transition: "opacity 0.6s var(--ease), transform 0.7s var(--ease)",
                  }}
                />
                <span
                  className="block w-full h-full rounded-full overflow-hidden transition-all duration-300 group-hover:scale-[1.07]"
                  style={{
                    border: "3px solid rgba(255, 255, 255, 0.92)",
                    boxShadow: "0 10px 26px rgba(60, 30, 30, 0.28)",
                  }}
                >
                  <img
                    src={thumb.image}
                    alt={thumb.alt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </span>
              </button>
            );
          })}

          {/* Horizontal Connector Line */}
          <div
            aria-hidden="true"
            className="absolute rounded-full bg-white/95"
            style={{
              height: "3px",
              width: `${rail.connectorWidth}px`,
              left: `${rail.connectorLeft}px`,
              top: `${rail.activeCenterY - 1.5}px`,
              transformOrigin: "right center",
              transform: connectorVisible ? "scaleX(1)" : "scaleX(0)",
              transition:
                "transform 0.45s var(--out), top 0.9s var(--ease), left 0.9s var(--ease)",
            }}
          />

          {/* Caption Block anchored right edge left of connector */}
          <div
            className="absolute flex items-center gap-4 text-right"
            style={{
              right: `${viewport.w - rail.captionRightEdge}px`,
              top: `${rail.activeCenterY}px`,
              transform: "translateY(-50%)",
              transition: "top 0.9s var(--ease), right 0.9s var(--ease)",
            }}
          >
            <div
              className="flex flex-col items-end"
              style={{
                clipPath: captionVisible ? "inset(0 0% 0 0)" : "inset(0 100% 0 0)",
                transition: "clip-path 0.9s var(--out)",
              }}
            >
              <h2
                className="font-ui font-light text-white leading-[1.05] whitespace-nowrap"
                style={{
                  fontSize: "clamp(26px, 2.75vw, 40px)",
                  textShadow: "0 6px 24px rgba(55, 30, 35, 0.35)",
                }}
              >
                {captionSlide.captionTitle}
              </h2>
              <p
                className="mt-2 font-ui font-normal text-white/88 leading-[1.45] max-w-[250px]"
                style={{
                  fontSize: "clamp(12px, 1vw, 14.5px)",
                  textShadow: "0 4px 16px rgba(55, 30, 35, 0.3)",
                }}
              >
                {captionSlide.captionDesc}
              </p>
            </div>

            {/* Vertical 3px bar growing from top */}
            <div
              aria-hidden="true"
              className="w-[3px] rounded-full bg-white/95 shrink-0"
              style={{
                height: `${rail.barHeight}px`,
                transformOrigin: "top center",
                transform: connectorVisible ? "scaleY(1)" : "scaleY(0)",
                transition: "transform 0.6s var(--out)",
              }}
            />
          </div>
        </div>
      )}

      {/* Mobile slide selector dots */}
      {isMobile && (
        <div
          className="absolute left-5 right-5 flex items-center justify-between gap-3"
          style={{
            zIndex: 14,
            bottom: `calc(${Math.round(heroHeight * 0.34)}px)`,
            opacity: railOpacity,
          }}
        >
          <div className="max-w-[60%]">
            <p className="font-ui font-light text-[22px] leading-tight text-white drop-shadow">
              {targetSlide.captionTitle}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {RAIL_THUMBNAILS.slice()
              .reverse()
              .map((thumb) => {
                const isActive = activeSlide === thumb.slideIndex;
                return (
                  <button
                    key={thumb.id}
                    type="button"
                    aria-label={thumb.label}
                    onClick={() => onChangeSlide(thumb.slideIndex)}
                    className={`rounded-full overflow-hidden border-2 border-white/90 transition-all duration-300 ${
                      isActive ? "w-12 h-12 ring-2 ring-white/50" : "w-8 h-8 opacity-80"
                    }`}
                  >
                    <img
                      src={thumb.image}
                      alt={thumb.alt}
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* Search Bar Slot above clouds */}
      <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 25 }}>
        {searchBarSlot}
      </div>
    </section>
  );
}
