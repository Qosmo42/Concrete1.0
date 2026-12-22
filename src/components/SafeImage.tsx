"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";
import { FALLBACK_IMAGE } from "@/data/images";

/** next/image that falls back to a local placeholder if a (hot-linked) photo fails to load. */
export function SafeImage({ src, alt, ...rest }: ImageProps) {
  const [failed, setFailed] = useState(false);
  return (
    <Image
      {...rest}
      alt={alt}
      src={failed ? FALLBACK_IMAGE : src}
      onError={() => setFailed(true)}
    />
  );
}
