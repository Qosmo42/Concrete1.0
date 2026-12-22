"use client";

import { useState } from "react";
import Image from "next/image";

type GalleryProps = {
  images: string[];
  name: string;
};

export default function Gallery({ images, name }: GalleryProps) {
  const [selected, setSelected] = useState(0);

  return (
    <div>
      <div className="relative h-72 w-full overflow-hidden rounded-2xl md:h-[420px]">
        <Image
          src={images[selected]}
          alt={`${name} photo ${selected + 1}`}
          fill
          priority
          sizes="(min-width: 1152px) 1152px, 100vw"
          className="object-cover"
        />
      </div>

      <div className="mt-3 grid grid-cols-4 gap-3">
        {images.map((src, i) => (
          <button
            key={src}
            onClick={() => setSelected(i)}
            aria-label={`Show photo ${i + 1}`}
            className={`relative h-20 overflow-hidden rounded-xl ring-2 transition ${
              i === selected ? "ring-brand" : "opacity-70 ring-transparent hover:opacity-100"
            }`}
          >
            <Image src={src} alt="" fill sizes="200px" className="object-cover" />
          </button>
        ))}
      </div>
    </div>
  );
}