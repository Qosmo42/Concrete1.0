'use client';

import { useRef } from 'react';
import Image from 'next/image';

type Shot = {
  src: string;
  alt: string;
  title: string;
};

export default function ScreenshotGallery({ shots }: { shots: Shot[] }) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scrollByAmount = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const amount = Math.min(280, Math.max(200, el.clientWidth * 0.7));
    el.scrollBy({ left: dir * amount, behavior: 'smooth' });
  };

  return (
    <div className="relative mx-auto max-w-6xl px-3 md:px-16">
      <button
        type="button"
        onClick={() => scrollByAmount(-1)}
        aria-label="Previous screenshots"
        className="absolute left-2 top-[42%] z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-secondary text-accent shadow-lg hover:border-accent md:left-3 md:flex md:h-11 md:w-11"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
          <path fillRule="evenodd" d="M7.72 12.53a.75.75 0 010-1.06l7.5-7.5a.75.75 0 111.06 1.06L9.31 12l6.97 6.97a.75.75 0 11-1.06 1.06l-7.5-7.5z" clipRule="evenodd" />
        </svg>
      </button>

      <div
        ref={scrollerRef}
        className="screenshot-gallery flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth py-2 pb-4"
        aria-label="VH777 app screenshots"
      >
        {shots.map((shot) => (
          <figure
            key={shot.src}
            className="screenshot-gallery-item w-[168px] shrink-0 snap-center overflow-hidden rounded-xl border border-line bg-secondary transition-colors hover:border-accent md:w-[210px]"
          >
            <Image
              src={shot.src}
              alt={shot.alt}
              width={720}
              height={1280}
              sizes="210px"
              className="h-auto w-full object-contain"
            />
            <figcaption className="p-3 text-center text-sm font-semibold text-accent">
              {shot.title}
            </figcaption>
          </figure>
        ))}
      </div>

      <button
        type="button"
        onClick={() => scrollByAmount(1)}
        aria-label="Next screenshots"
        className="absolute right-2 top-[42%] z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-secondary text-accent shadow-lg hover:border-accent md:right-3 md:flex md:h-11 md:w-11"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
          <path fillRule="evenodd" d="M16.28 11.47a.75.75 0 010 1.06l-7.5 7.5a.75.75 0 01-1.06-1.06L14.69 12 7.72 5.03a.75.75 0 011.06-1.06l7.5 7.5z" clipRule="evenodd" />
        </svg>
      </button>

      <div className="mt-3 flex items-center justify-center gap-3 md:hidden">
        <button
          type="button"
          onClick={() => scrollByAmount(-1)}
          aria-label="Previous screenshots"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-secondary text-accent shadow-sm"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
            <path fillRule="evenodd" d="M7.72 12.53a.75.75 0 010-1.06l7.5-7.5a.75.75 0 111.06 1.06L9.31 12l6.97 6.97a.75.75 0 11-1.06 1.06l-7.5-7.5z" clipRule="evenodd" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => scrollByAmount(1)}
          aria-label="Next screenshots"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-secondary text-accent shadow-sm"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
            <path fillRule="evenodd" d="M16.28 11.47a.75.75 0 010 1.06l-7.5 7.5a.75.75 0 01-1.06-1.06L14.69 12 7.72 5.03a.75.75 0 011.06-1.06l7.5 7.5z" clipRule="evenodd" />
          </svg>
        </button>
      </div>
    </div>
  );
}
