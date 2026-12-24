'use client';

import { createLight, type Light, type Shape } from './rim-light';

/**
 * One hidden WebGL canvas draws every small picture and every tile: a browser allows only a handful of them on a page. The
 * plain canvas beside it takes the drawing over, and the page copies from that one.
 */
let shared: { canvas: HTMLCanvasElement; sheet: HTMLCanvasElement; draw: ReturnType<typeof createLight> } | null = null;
const painter = () => {
  // A phone may take the graphics chip away while the page is in the background.
  if (!shared || shared.canvas.getContext('webgl')?.isContextLost()) {
    const canvas = document.createElement('canvas');
    shared = { canvas, sheet: document.createElement('canvas'), draw: createLight(canvas) };
  }
  return shared;
};

/** Whether this browser can draw a light at all. */
export const canDraw = () => Boolean(painter().draw);

/** False for the moment the graphics chip takes to make the shader. Drawing then would hold the whole page up. */
export const canDrawNow = () => painter().draw?.ready() ?? true;

/** Where a light goes, in pixels from the top left corner. */
type Spot = { light: Light; x: number; y: number; width: number; height: number; from?: Shape; morph?: number };

/**
 * Draws lights beside each other, and hands back a way to copy a part of them onto a canvas on the page.
 *
 * Two things take far longer than the drawing. A canvas that changes size makes the browser throw its memory away and ask
 * for more, so this one only ever grows. And Safari and Firefox fetch the whole of it from the graphics chip for every
 * copy, so it is fetched once, for all the lights together.
 */
export function drawLights(spots: Spot[]) {
  const { canvas, sheet, draw } = painter();
  const flat = sheet.getContext('2d');
  if (!draw || !flat) return null;
  const right = Math.max(...spots.map(({ x, width }) => x + width));
  const bottom = Math.max(...spots.map(({ y, height }) => y + height));
  for (const one of [canvas, sheet]) {
    if (one.width < right) one.width = right;
    if (one.height < bottom) one.height = bottom;
  }
  // WebGL counts from the bottom, a 2D canvas from the top.
  const drawn = spots.every(({ light, x, y, width, height, from, morph }) =>
    draw(light, width, height, from, morph, x, canvas.height - y - height),
  );
  if (!drawn) return null;
  // Nothing of the last drawing may show through a light without a background.
  flat.globalCompositeOperation = 'copy';
  flat.drawImage(canvas, 0, 0);

  return (to: HTMLCanvasElement, x = 0, y = 0) => {
    // Past the lights may lie what was drawn there before.
    const [width, height] = [Math.min(to.width, right - x), Math.min(to.height, bottom - y)];
    to.getContext('2d')?.drawImage(sheet, x, y, width, height, 0, 0, width, height);
  };
}
