"use client";

import React from "react";
import { motion, useScroll, useSpring } from "motion/react";

export const DOUGH_SPRING = {
  type: "spring" as const,
  stiffness: 260,
  damping: 22,
  mass: 0.85,
};

export const POP_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 20,
};

export const TAB_SPRING = {
  type: "spring" as const,
  stiffness: 380,
  damping: 30,
};

export const SILKY_EASE = [0.16, 1, 0.3, 1] as const;

export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 30,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] origin-left bg-gold"
    />
  );
}
