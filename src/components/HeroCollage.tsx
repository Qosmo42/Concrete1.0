"use client";

import Image from "next/image";
import { useRef, type CSSProperties, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { A, Tag } from "./ui";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/**
 * A piece of the collage. Three nested wrappers so the three motions never fight:
 * outer = scroll parallax, middle = pointer offset, inner = intro fly-in.
 */
function Piece({
  depth,
  spin = 0,
  style,
  className = "",
  children,
}: {
  depth: number;
  spin?: number;
  style: CSSProperties;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div data-layer data-depth={depth} data-spin={spin} className={`absolute ${className}`} style={style}>
      <div data-mouse>
        <div data-intro>{children}</div>
      </div>
    </div>
  );
}

export default function HeroCollage() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const intros = gsap.utils.toArray<HTMLElement>("[data-intro]", root.current);
        gsap.from(intros, {
          x: () => gsap.utils.random(-170, 170),
          y: () => gsap.utils.random(-120, 140),
          rotate: () => gsap.utils.random(-18, 18),
          scale: 0.86,
          opacity: 0,
          duration: 1.3,
          ease: "expo.out",
          stagger: 0.07,
          delay: 0.25,
        });
      });

      mm.add("(prefers-reduced-motion: no-preference) and (min-width: 1024px)", () => {
        const stage = root.current!;
        const layers = gsap.utils.toArray<HTMLElement>("[data-layer]", stage);

        // Scroll: each layer drifts at its own speed; small pieces turn like loose beans.
        layers.forEach((el) => {
          const d = Number(el.dataset.depth);
          const s = Number(el.dataset.spin);
          gsap.to(el, {
            y: -d * 130,
            rotate: s,
            ease: "none",
            scrollTrigger: { trigger: stage, start: "top 20%", end: "bottom top", scrub: 0.6 },
          });
        });

        // Pointer: the stage tilts, layers shift by depth.
        const tiltX = gsap.quickTo(stage.querySelector("[data-tilt]"), "rotationX", { duration: 0.8, ease: "power3" });
        const tiltY = gsap.quickTo(stage.querySelector("[data-tilt]"), "rotationY", { duration: 0.8, ease: "power3" });
        const movers = layers.map((el) => {
          const m = el.querySelector<HTMLElement>("[data-mouse]")!;
          return {
            d: Number(el.dataset.depth),
            x: gsap.quickTo(m, "x", { duration: 0.9, ease: "power3" }),
            y: gsap.quickTo(m, "y", { duration: 0.9, ease: "power3" }),
          };
        });
        const fine = window.matchMedia("(pointer: fine)").matches;
        if (!fine) return;
        const onMove = (e: PointerEvent) => {
          const r = stage.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width - 0.5;
          const py = (e.clientY - r.top) / r.height - 0.5;
          tiltY(px * 9);
          tiltX(-py * 7);
          movers.forEach((m) => {
            m.x(px * m.d * 26);
            m.y(py * m.d * 22);
          });
        };
        const onLeave = () => {
          tiltX(0);
          tiltY(0);
          movers.forEach((m) => {
            m.x(0);
            m.y(0);
          });
        };
        stage.addEventListener("pointermove", onMove);
        stage.addEventListener("pointerleave", onLeave);
        return () => {
          stage.removeEventListener("pointermove", onMove);
          stage.removeEventListener("pointerleave", onLeave);
        };
      });
    },
    { scope: root },
  );

  return (
    <figure ref={root} className="relative">
      <div className="relative aspect-[1/1] w-full [perspective:1400px] sm:aspect-[6/5] lg:aspect-[1/1]">
        <div data-tilt className="absolute inset-0 [transform-style:preserve-3d]">
          {/* soft brand light behind the cards */}
          <div
            aria-hidden
            className="absolute inset-[12%] rounded-full opacity-60 blur-3xl"
            style={{ background: "radial-gradient(circle at 35% 40%, #17b6d633, transparent 60%), radial-gradient(circle at 70% 65%, #8445ec2e, transparent 60%)" }}
          />

          {/* Browser: website */}
          <Piece depth={0.35} style={{ left: "0%", top: "15%", width: "74%" }}>
            <div className="device overflow-hidden">
              <div className="browser-bar" aria-hidden>
                <i />
                <i />
                <i />
                <span className="ml-3 truncate text-xs text-ink-3">harbourlanegrocer.demo</span>
              </div>
              <Image
                src="/shots/essential-hero.webp"
                alt="Fictional Essential website demo for a local grocer"
                width={1280}
                height={720}
                priority
                sizes="(min-width:1024px) 460px, 78vw"
                className="h-auto w-full"
              />
            </div>
          </Piece>

          {/* Dashboard: business tools */}
          <Piece depth={0.65} style={{ right: "0%", top: "57%", width: "56%" }}>
            <div className="device overflow-hidden">
              <Image
                src="/shots/toy-chest-dashboard.webp"
                alt="Fictional owner dashboard demo with orders and stock"
                width={1100}
                height={660}
                sizes="(min-width:1024px) 360px, 60vw"
                className="h-auto w-full"
              />
            </div>
          </Piece>

          {/* Phone: app / shop */}
          <Piece depth={1} style={{ right: "3%", top: "1%", width: "27%" }}>
            <div className="overflow-hidden rounded-[22px] border-[5px] border-ink bg-ink shadow-[0_30px_60px_-25px_rgba(16,24,38,0.55)]">
              <Image
                src="/shots/hearth-slice-clean-preview.webp"
                alt="Fictional takeaway ordering app demo on a phone"
                width={510}
                height={1216}
                sizes="(min-width:1024px) 170px, 29vw"
                className="h-auto w-full rounded-[16px]"
              />
            </div>
          </Piece>

          {/* Loose pieces */}
          <Piece depth={2.1} spin={28} style={{ left: "50%", top: "30%" }}>
            <svg width="26" height="30" viewBox="0 0 26 30" aria-hidden className="drop-shadow-[0_6px_10px_rgba(16,24,38,0.3)]">
              <path d="M2 2l20 11-9 2.5L8.5 26 2 2z" fill="#101826" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
            </svg>
          </Piece>
          <Piece depth={1.6} spin={-6} style={{ left: "2%", top: "76%" }}>
            <A to="/business#starting-prices" className="block origin-top-left scale-[0.72] rounded-lg sm:scale-100">
              <Tag label="Managed" price="Websites from £59/mo" note="See prices" tilt={-4} />
            </A>
          </Piece>
        </div>
      </div>
      <figcaption className="mt-2 text-right text-xs text-ink-3">Fictional demo screens</figcaption>
    </figure>
  );
}
