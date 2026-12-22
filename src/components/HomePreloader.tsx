"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BrandLogo } from "./BrandLogo";

const PRELOADER_STORAGE_KEY = "techtears_home_intro_v1";

/**
 * First-visit-only architectural preloader for the Homepage.
 * Uses sessionStorage so navigating back to "/" from /shop or /products/[slug]
 * never replays the curtain animation within the same session.
 */
export function HomePreloader() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let rafId: number | undefined;
    let hideTimer: number | undefined;
    let previousOverflow = "";

    try {
      const alreadySeen = window.sessionStorage.getItem(PRELOADER_STORAGE_KEY);
      if (alreadySeen) {
        return;
      }

      window.sessionStorage.setItem(PRELOADER_STORAGE_KEY, "1");
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";

      rafId = window.requestAnimationFrame(() => {
        setVisible(true);
      });

      hideTimer = window.setTimeout(() => {
        setVisible(false);
        document.body.style.overflow = previousOverflow;
      }, 1600);
    } catch {
      // Fallback if sessionStorage is unavailable
    }

    return () => {
      if (rafId !== undefined) window.cancelAnimationFrame(rafId);
      if (hideTimer !== undefined) window.clearTimeout(hideTimer);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="home-preloader"
          initial={{ y: "0%" }}
          exit={{
            y: "-100%",
            transition: { duration: 0.72, ease: [0.76, 0, 0.24, 1] },
          }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#040B16] px-6"
          aria-hidden="true"
        >
          {/* Subtle architectural top hairline */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#38BDF8]/40 to-transparent" />

          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center"
          >
            <BrandLogo variant="dark" className="h-16 sm:h-20 w-auto" />

            {/* Precision hairline progress bar */}
            <div className="mt-9 h-[1.5px] w-48 overflow-hidden bg-white/15">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 1.05, delay: 0.2, ease: [0.65, 0, 0.35, 1] }}
                className="h-full w-full origin-left bg-gradient-to-r from-[#38BDF8] to-[#1B4FD8]"
              />
            </div>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.72 }}
              transition={{ duration: 0.5, delay: 0.35 }}
              className="mt-4 font-display italic text-xs tracking-[0.22em] text-[#93ABC7] uppercase"
            >
              Enterprise Hardware · Ghana
            </motion.p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
