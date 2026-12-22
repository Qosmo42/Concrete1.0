"use client";

import { useEffect, useRef } from "react";

function seededRandom(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export default function Stars() {
  const background = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = background.current;
    if (!element) return;

    // Repeat a small tile instead of rendering thousands of individual spans.
    const tile = document.createElement("canvas");
    const ctx = tile.getContext("2d");
    if (!ctx) return;
    const size = 768;
    tile.width = tile.height = size * 2;
    ctx.scale(2, 2);
    ctx.fillStyle = "white";
    for (let i = 0; i < 760; i++) {
      ctx.globalAlpha = seededRandom(i * 4 + 4) * 0.6 + 0.3;
      ctx.beginPath();
      ctx.arc(
        seededRandom(i * 4 + 1) * size,
        seededRandom(i * 4 + 2) * size,
        seededRandom(i * 4 + 3) * 0.75 + 0.25,
        0, Math.PI * 2,
      );
      ctx.fill();
    }
    element.style.backgroundImage = "url(" + tile.toDataURL() + ")";
  }, []);

  return (
    <div
      ref={background}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 opacity-60 sm:opacity-80 lg:opacity-100"
      style={{ backgroundSize: "768px 768px" }}
    />
  );
}
