'use client';

export const FPS = 30;
/** Seconds of video from a light that stands still. One that moves lasts one turn, so its end runs into its start. */
export const STILL = 10;

/**
 * As many pixels as 4K, or else as Full HD, each with the H.264 level that holds them at 30 frames a second.
 * The bitrate is only for browsers that cannot hold one quality.
 */
const SIZES = [
  { pixels: 3840 * 2160, codec: 'avc1.640033', bitrate: 60e6 },
  { pixels: 1920 * 1080, codec: 'avc1.640028', bitrate: 20e6 },
];
/** H.264 has no transparency, so a light without a background is VP9. No chip writes that, and at 4K a loop takes minutes. */
const CLEAR_SIZES = [{ pixels: 1920 * 1080, codec: 'vp09.00.40.08', bitrate: 20e6 }];

/** Both store colour for every second pixel, so both sides are even. */
const even = (n: number) => 2 * Math.round(n / 2);

/** The biggest video of this shape the browser can write, or null where it can write none. */
export async function videoSize(ratio: number, transparent: boolean) {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const { pixels, codec, bitrate } of transparent ? CLEAR_SIZES : SIZES) {
    const size = { width: even(Math.sqrt(pixels * ratio)), height: even(Math.sqrt(pixels / ratio)), codec, bitrate };
    const { supported } = await VideoEncoder.isConfigSupported({ ...size, framerate: FPS });
    if (supported) return size;
  }
  return null;
}
