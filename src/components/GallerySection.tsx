import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { COUPLE_PHOTOS } from '../data/weddingData';
import { LotusFlowerSVG } from './BuddhistMotifs';

export const GallerySection: React.FC = () => {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % COUPLE_PHOTOS.length);
    }, 3800);
    return () => window.clearInterval(id);
  }, []);

  const currentPhoto = COUPLE_PHOTOS[activeIndex];
  const photoPositions = COUPLE_PHOTOS.map((photo, index) => {
    const relativeIndex = (index - activeIndex + COUPLE_PHOTOS.length) % COUPLE_PHOTOS.length;
    return {
      photo,
      index,
      offset:
        relativeIndex > COUPLE_PHOTOS.length / 2
          ? relativeIndex - COUPLE_PHOTOS.length
          : relativeIndex,
    };
  });

  return (
    <section
      id="gallery"
      className="relative bg-[#071B3A] py-16 sm:py-24 text-[#FFF9ED]"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Section Header */}
        <div className="mb-10 sm:mb-12 text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-start gap-2.5 mb-2">
            <LotusFlowerSVG className="h-5 w-8 text-[#D4AF65]" />
            <span className="text-xs uppercase tracking-[0.22em] text-[#E8C984]">
              Captured Moments
            </span>
          </div>
          <h2 className="font-serif text-3xl sm:text-4xl md:text-5xl font-semibold text-[#FFF9ED]">
            Tushar &amp; Sakshi
          </h2>
        </div>

        {/* Pure Animated 3D Slideshow (No Grid View, No Pop-up Lightbox) */}
        <div className="space-y-6">
          <div className="relative overflow-hidden rounded-2xl border border-[#D4AF65]/45 bg-[#0B2752] shadow-[0_24px_70px_rgba(0,0,0,0.45)]">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
              {/* Animated Portrait Carousel */}
              <div className="relative flex aspect-[4/5] items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_center,_#123D75_0%,_#05142C_72%)] [perspective:1400px] sm:aspect-[4/3] lg:col-span-7 lg:aspect-auto lg:min-h-[540px]">
                {photoPositions.map(({ photo, offset }) => {
                  const isActive = offset === 0;
                  const isAdjacent = Math.abs(offset) === 1;
                  const opacity = isActive ? 1 : isAdjacent ? 0.68 : 0.08;

                  return (
                    <motion.div
                      key={photo.id}
                      aria-hidden={!isActive}
                      animate={{
                        x: offset * 240,
                        scale: isActive ? 1 : isAdjacent ? 0.78 : 0.62,
                        rotateY: offset * -20,
                        opacity,
                      }}
                      transition={{
                        type: 'spring',
                        stiffness: 72,
                        damping: 18,
                        mass: 0.9,
                      }}
                      style={{
                        zIndex: isActive ? 30 : isAdjacent ? 20 : 10,
                      }}
                      className="pointer-events-none absolute left-1/2 top-1/2 h-[82%] w-[72%] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-[#D4AF65]/70 bg-[#071B3A] shadow-[0_24px_65px_rgba(0,0,0,0.55)] select-none sm:h-[86%] sm:w-[42%] lg:w-[48%]"
                    >
                      <img
                        src={photo.src}
                        alt={photo.alt}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        style={{ objectPosition: photo.objectPosition || '50% 20%' }}
                        className="h-full w-full object-cover"
                      />
                    </motion.div>
                  );
                })}
              </div>

              {/* Editorial Story Caption Column */}
              <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-10 bg-gradient-to-br from-[#0F2F60] to-[#071B3A]">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={currentPhoto.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <p className="text-xs uppercase tracking-[0.2em] text-[#D4AF65] tabular-nums">
                      Portrait {String(activeIndex + 1).padStart(2, '0')} of{' '}
                      {String(COUPLE_PHOTOS.length).padStart(2, '0')}
                    </p>
                    <h3 className="mt-3 font-serif text-3xl sm:text-4xl font-semibold text-[#FFF9ED]">
                      {currentPhoto.caption}
                    </h3>
                    <p className="mt-3 text-sm sm:text-base leading-relaxed text-[#FFF9ED]/80">
                      {currentPhoto.subtitle}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
