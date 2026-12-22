"use client";

import { useEffect, useRef } from "react";
import "./scroll-text-marquee.css";

/** Lama satu teks melintas; dikalikan jumlah teks agar kecepatannya tetap. */
const SECONDS_PER_ITEM = 9;
const MAX_BOOST = 4;

/**
 * Teks berjalan satu baris yang mengikuti scroll: turun = ke kiri, naik = ke kanan,
 * dan melaju lebih cepat selama halaman digulir.
 */
export default function ScrollTextMarquee({ items }: { items: string[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const duration = items.length * SECONDS_PER_ITEM;

  useEffect(() => {
    const track = trackRef.current!;
    // Animasi mundur berhenti di waktu 0, jadi sediakan 1000 putaran utuh untuk dimundurkan.
    const reserve = duration * 1000 * 1000;
    let frame = 0;
    let direction = 1;
    let rate = 1;
    let lastY = window.scrollY;

    const update = () => {
      const distance = window.scrollY - lastY;
      lastY = window.scrollY;
      if (distance) direction = Math.sign(distance);
      const target = direction * (1 + Math.min(Math.abs(distance) / 10, MAX_BOOST));
      rate += (target - rate) * 0.1;
      if (Math.abs(rate - direction) < 0.01) rate = direction;

      track.getAnimations().forEach((animation) => {
        const time = Number(animation.currentTime);
        if (time < reserve) animation.currentTime = time + reserve;
        animation.updatePlaybackRate(rate);
      });
      frame = rate === direction ? 0 : requestAnimationFrame(update);
    };
    const handleScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      cancelAnimationFrame(frame);
    };
  }, [duration]);

  // Dua salinan identik: saat yang pertama habis melintas, yang kedua tepat berada di posisi awalnya.
  return (
    <div className="marquee">
      <div ref={trackRef} className="marquee-track" style={{ animationDuration: `${duration}s` }}>
        {[false, true].map((isCopy) => (
          <ul key={String(isCopy)} className="marquee-group" aria-hidden={isCopy}>
            {items.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        ))}
      </div>
    </div>
  );
}
