"use client";

import React from "react";
import { motion } from "motion/react";
import { cn } from "cn";
import { DOUGH_SPRING, SILKY_EASE } from "@/components/motion-primitives";

interface BrandMedallionProps {
  className?: string;
  size?: number;
}

export function BrandMedallion({ className, size = 40 }: BrandMedallionProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Logo Donat Tempo"
      className={cn("shrink-0", className)}
    >
      <circle
        cx="60"
        cy="60"
        r="56"
        fill="#432539"
        stroke="#C9AE82"
        strokeWidth="4.5"
      />
      <text
        x="60"
        y="40"
        textAnchor="middle"
        fill="#F6EFE5"
        fontSize="14"
        fontWeight="500"
        letterSpacing="0.22em"
        style={{ fontFamily: "var(--font-sans), sans-serif" }}
      >
        donat
      </text>
      <text
        x="52"
        y="69"
        textAnchor="middle"
        fill="#F6EFE5"
        fontSize="30"
        fontWeight="700"
        letterSpacing="-0.03em"
        style={{ fontFamily: "var(--font-display), sans-serif" }}
      >
        temp
      </text>
      <circle cx="94" cy="61" r="8.2" fill="#F6EFE5" />
      <circle cx="94" cy="61" r="2.6" fill="#432539" />
      <path
        d="M30 78C39 95 81 95 90 78"
        stroke="#F6EFE5"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="60" cy="91" r="4.2" fill="#F6EFE5" />
    </svg>
  );
}

interface TempoArcDividerProps {
  className?: string;
}

export function TempoArcDivider({ className }: TempoArcDividerProps) {
  return (
    <div
      aria-hidden="true"
      className={cn("mx-auto flex max-w-7xl justify-center px-4", className)}
    >
      <svg
        width="160"
        height="26"
        viewBox="0 0 160 26"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="text-gold overflow-visible"
      >
        <motion.path
          d="M8 4C34 22 126 22 152 4"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeOpacity="0.75"
          initial={{ pathLength: 0, opacity: 0.3 }}
          whileInView={{ pathLength: 1, opacity: 1 }}
          viewport={{ once: true, amount: 0.6 }}
          transition={{ duration: 0.85, ease: SILKY_EASE }}
        />
        <motion.circle
          cx="80"
          cy="18"
          r="3.8"
          fill="currentColor"
          initial={{ scale: 0, opacity: 0 }}
          whileInView={{ scale: 1, opacity: 1 }}
          viewport={{ once: true, amount: 0.6 }}
          transition={{ ...DOUGH_SPRING, delay: 0.45 }}
        />
      </svg>
    </div>
  );
}
