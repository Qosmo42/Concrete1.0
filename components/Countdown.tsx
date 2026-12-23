"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { EVENT } from "@/lib/event";
import { MOTION } from "@/lib/motion";
import { Smoke } from "./Atmosphere";
import Heading from "./Heading";
import SoundWaves from "./SoundWaves";

const two = (n: number) => String(n).padStart(2, "0");
const BARS = [0.35, 0.6, 0.45, 0.85, 1, 0.7, 0.95, 0.5, 0.65, 0.3];

/**
 * A gramophone in one picture, taken apart so it can play: the record's label turns,
 * light travels over the grooves, and the tonearm settles. The figures stay still above it.
 */
export default function Countdown() {
  const root = useRef<HTMLElement>(null);
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((EVENT.startsAt - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  useGSAP(
    () => {
      gsap.matchMedia().add(MOTION, () => {
        gsap.fromTo(
          ".gram",
          { y: 80, opacity: 0 },
          { y: 0, opacity: 1, ease: "none", scrollTrigger: { trigger: root.current, start: "top 90%", end: "top 25%", scrub: 0.8 } },
        );
        // The arm swings in from its rest, then lowers with a slight give as the needle meets the groove.
        gsap
          .timeline({ scrollTrigger: { trigger: root.current, start: "top 35%" } })
          .fromTo(".tonearm", { rotate: -21 }, { rotate: 1.4, duration: 2.8, ease: "power2.inOut" }, 0.2)
          .to(".tonearm", { rotate: 0, duration: 0.9, ease: "sine.out" })
          .fromTo(".clock-days", { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 1.5, ease: "power3.out" }, 0.6)
          .fromTo(".clock-rest > div", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 1.3, stagger: 0.22, ease: "power3.out" }, 1.1);
        // From then on it never rests: a slow drift across the grooves, with a small lift on the beat.
        gsap.timeline({ scrollTrigger: { trigger: root.current, start: "top 35%" }, delay: 3.9, repeat: -1, defaults: { ease: "sine.inOut" } })
          .to(".tonearm", { rotate: 3, duration: 3.4 })
          .to(".tonearm", { rotate: 1.3, duration: 2 })
          .to(".tonearm", { rotate: 2.4, duration: 1.8 })
          .to(".tonearm", { rotate: -1.6, duration: 3.8 })
          .to(".tonearm", { rotate: 0, duration: 1.8 });
        gsap.to(".tonearm", { yPercent: 0.5, duration: 0.715, ease: "sine.inOut", repeat: -1, yoyo: true });
      });
    },
    { scope: root },
  );

  const s = left ?? 0;
  const d = Math.floor(s / 86400);
  const h = Math.floor(s / 3600) % 24;
  const m = Math.floor(s / 60) % 60;
  const show = (v: string) => (left === null ? "\u00a0" : v);
  const arrived = left === 0;
  const rest = [
    [two(h), "Hours"],
    [two(m), "Minutes"],
    [two(s % 60), "Seconds"],
  ];

  return (
    <section ref={root} className="scene countdown">
      <div className="gram-back" aria-hidden />
      <div className="gram">
        <img className="gram-plate" src="/stage/gramophone.webp" alt="" draggable={false} />
        <SoundWaves className="gram-waves" lines={4} />
        <div className="gram-halo" aria-hidden />
        <div className="disc" aria-hidden>
          <i className="disc-turn" />
          <i className="disc-light" />
        </div>
        <div className="label" aria-hidden>
          <div className="flat">
            <div>
              <img src="/stage/label.webp" alt="" draggable={false} />
            </div>
          </div>
        </div>
        {!arrived && <Heading className="gram-heading">THE RHYTHM BEGINS IN</Heading>}
        <div className="pulse" aria-hidden>
          {BARS.map((b, i) => (
            <i key={i} style={{ "--h": b, animationDelay: `${-((i * 0.37) % 1.43)}s` } as React.CSSProperties} />
          ))}
        </div>
        {arrived ? (
          <p className="arrived gold-text">The Night Has Arrived</p>
        ) : (
          <div
            className="clock"
            role="timer"
            aria-label={left === null ? "Countdown" : `${d} days, ${h} hours and ${m} minutes until the evening begins`}
          >
            <div className="clock-days" aria-hidden>
              <p className={`num ${d > 9 ? "wide" : ""}`}>{show(String(d))}</p>
              <p className="unit">{d === 1 ? "Day" : "Days"}</p>
            </div>
            <div className="clock-rest" aria-hidden>
              {rest.map(([v, u]) => (
                <div key={u}>
                  <p className="num">{show(v)}</p>
                  <p className="unit">{u}</p>
                </div>
              ))}
            </div>
          </div>
        )}
        <img className="tonearm" src="/stage/tonearm.webp" alt="" draggable={false} />
      </div>
      <Smoke className="low" />
    </section>
  );
}
