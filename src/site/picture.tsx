'use client';

import { useEffect, useRef } from 'react';

import { canDrawNow, drawLights } from '@/light/painter';
import { createLight, type Light } from '@/light/rim-light';

/** Painted when it comes near the screen, and painted again only while it is there. */
export function Picture({ light, className }: { light: Light; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(light);
  const latest = useRef(key);
  const repaint = useRef(() => {});

  useEffect(() => {
    latest.current = key;
    repaint.current();
  }, [key]);

  useEffect(() => {
    const canvas = ref.current!;
    let near = false;
    let frame = 0;
    const paint = () => {
      cancelAnimationFrame(frame);
      if (!near) return;
      if (!canDrawNow()) {
        frame = requestAnimationFrame(paint);
        return;
      }
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.round(canvas.clientWidth * ratio);
      const height = Math.round(canvas.clientHeight * ratio);
      if (!width || !height) return;
      const light = JSON.parse(latest.current) as Light;
      const copy = drawLights([{ light, x: 0, y: 0, width, height }]);
      if (!copy) return;
      canvas.width = width;
      canvas.height = height;
      copy(canvas);
    };
    repaint.current = paint;
    const size = new ResizeObserver(paint);
    size.observe(canvas);
    const view = new IntersectionObserver(
      ([entry]) => {
        near = entry.isIntersecting;
        paint();
      },
      { rootMargin: '200px' },
    );
    view.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      repaint.current = () => {};
      size.disconnect();
      view.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={className}
      style={{ background: `linear-gradient(${light.top}, ${light.bottom})` }}
    />
  );
}

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // An iPhone asks first, and the file has to be there still when the answer comes.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * The picture as a file, 3840 px on its long side. Safari cannot write WebP and hands back a PNG. A light without a
 * background is always a PNG: more programs keep its transparency.
 */
export async function saveImage(light: Light, ratio: number) {
  const canvas = document.createElement('canvas');
  const draw = createLight(canvas);
  const width = Math.round(ratio >= 1 ? 3840 : 3840 * ratio);
  const height = Math.round(ratio >= 1 ? 3840 / ratio : 3840);
  [canvas.width, canvas.height] = [width, height];
  const drawn = draw?.(light, width, height);
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, light.transparent ? 'image/png' : 'image/webp', 0.95),
  );
  canvas.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext();
  if (!drawn || !blob) throw new Error('The picture could not be drawn');
  saveFile(blob, `rim-light-${width}x${height}.${blob.type.split('/')[1]}`);
}
