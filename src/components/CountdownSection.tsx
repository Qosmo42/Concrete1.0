import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { DharmachakraSVG, LotusFlowerSVG } from './BuddhistMotifs';
import { COUPLE_DATA } from '../data/weddingData';

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isPast: boolean;
}

function calculateTimeLeft(targetIso: string): TimeLeft {
  const target = new Date(targetIso).getTime();
  const now = Date.now();
  const diff = target - now;

  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isPast: true };
  }

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const seconds = Math.floor((diff / 1000) % 60);

  return { days, hours, minutes, seconds, isPast: false };
}

const DigitBox: React.FC<{ value: number; label: string }> = ({ value, label }) => {
  const formatted = String(value).padStart(2, '0');

  return (
    <div className="group relative flex flex-col items-center overflow-hidden rounded-2xl border border-[#E8C984]/40 bg-gradient-to-b from-[#144380]/85 via-[#0B2752]/90 to-[#06162F]/95 px-3 py-5 shadow-[0_20px_44px_rgba(0,0,0,0.28)] backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-[#F2D794]/75 hover:shadow-[0_26px_54px_rgba(0,0,0,0.34)] sm:px-6 sm:py-7">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#E8C984]/90 to-transparent" />
      <div className="relative h-11 sm:h-14 w-full overflow-hidden flex items-center justify-center">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={formatted}
            initial={{ y: 14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -14, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="font-serif text-4xl font-bold leading-none text-[#F2D794] tabular-nums drop-shadow-[0_2px_12px_rgba(232,201,132,0.24)] sm:text-5xl"
          >
            {formatted}
          </motion.span>
        </AnimatePresence>
      </div>
      <span className="mt-2.5 text-[11px] font-medium uppercase tracking-[0.22em] text-[#FFF9ED]/85">
        {label}
      </span>
    </div>
  );
};

export const CountdownSection: React.FC = () => {
  const [timeLeft, setTimeLeft] = useState<TimeLeft>(() =>
    calculateTimeLeft(COUPLE_DATA.weddingDateIso)
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeLeft(calculateTimeLeft(COUPLE_DATA.weddingDateIso));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section
      id="countdown"
      className="relative overflow-hidden bg-gradient-to-b from-[#123D75] via-[#0E3160] to-[#06162F] py-20 text-[#FFF9ED] sm:py-24"
    >
      {/* Subtle Background Dharmachakra */}
      <div
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-[0.07]"
        aria-hidden="true"
      >
        <DharmachakraSVG className="h-[420px] w-[420px] animate-spin-dharma" />
      </div>

      <div className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6 text-center">
        <div className="flex justify-center mb-3">
          <LotusFlowerSVG className="h-7 w-12 text-[#D4AF65]" />
        </div>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="text-xs sm:text-sm uppercase tracking-[0.22em] text-[#E8C984]"
        >
          Sunday, 14 February 2027 · 6:05 PM IST
        </motion.p>

        <motion.h2
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.9, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="mt-2 font-serif text-3xl sm:text-4xl md:text-5xl font-semibold text-[#FFF9ED]"
        >
          Counting Every Moment Until Forever
        </motion.h2>

        {timeLeft.isPast ? (
          <div className="mx-auto mt-8 max-w-xl rounded-xl border border-[#D4AF65]/50 bg-[#071B3A]/70 px-6 py-8">
            <p className="font-serif text-2xl sm:text-3xl font-semibold text-[#E8C984]">
              Happily Celebrated in the Light of Dhamma
            </p>
            <p className="mt-2 text-sm sm:text-base text-[#FFF9ED]/85">
              Thank you for blessing Tushar &amp; Sakshi as they began their lifelong journey together on 14 February 2027.
            </p>
          </div>
        ) : (
          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-5">
            <DigitBox value={timeLeft.days} label="Days" />
            <DigitBox value={timeLeft.hours} label="Hours" />
            <DigitBox value={timeLeft.minutes} label="Minutes" />
            <DigitBox value={timeLeft.seconds} label="Seconds" />
          </div>
        )}
      </div>
    </section>
  );
};
