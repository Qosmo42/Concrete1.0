'use client';

import {
  BufferTarget,
  Mp4OutputFormat,
  Output,
  Quality,
  VideoSample,
  VideoSampleSource,
  WebMOutputFormat,
} from 'mediabunny';

import { createLight, type Light } from '@/light/rim-light';

import { saveFile } from './picture';
import { FPS, STILL, videoSize } from './video-size';

// This file brings Mediabunny with it, so it loads on the first press and not with the page.

/**
 * One quality for every frame, 0 (best) to 51. A bitrate starves the first frame of its grain, and a loop shows that as
 * a jump each time round. At 18 the grain stays and dark fades have no bands.
 */
const QUANTIZER = 18;

/**
 * What is on the canvas, as plain colour and cover. A frame taken from the canvas itself has its colour multiplied on the
 * way, which leaves noise in the faint parts and makes the file four times as big.
 */
function pixels(gl: WebGLRenderingContext, width: number, height: number) {
  const row = width * 4;
  const upsideDown = new Uint8Array(row * height);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, upsideDown);
  const data = new Uint8Array(upsideDown.length);
  for (let y = 0; y < height; y++) data.set(upsideDown.subarray(y * row, (y + 1) * row), (height - 1 - y) * row);
  return data;
}

/** The light as an MP4, or as a WebM where it has no background, made in the browser. `tell` hears how much is done, 0 to 1. */
export async function saveVideo(light: Light, ratio: number, tell: (part: number) => void, signal: AbortSignal) {
  const size = await videoSize(ratio, light.transparent);
  const canvas = document.createElement('canvas');
  const draw = createLight(canvas);
  const gl = canvas.getContext('webgl');
  const output = new Output({
    format: light.transparent ? new WebMOutputFormat() : new Mp4OutputFormat(),
    target: new BufferTarget(),
  });
  try {
    if (!size || !draw || !gl) throw new Error('This browser cannot write the video');
    const { width, height, codec, bitrate } = size;
    [canvas.width, canvas.height] = [width, height];
    const film = new VideoSampleSource({
      codec: light.transparent ? 'vp9' : 'avc',
      fullCodecString: codec,
      alpha: light.transparent ? 'keep' : 'discard',
      quality: new Quality({ quantizer: QUANTIZER, bitrate }),
    });
    output.addVideoTrack(film, { frameRate: FPS });
    await output.start();

    const frames = Math.round((light.turn || STILL) * FPS);
    const step = light.turn ? 360 / frames : 0;
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      if (!draw({ ...light, soft: light.soft + i * step }, width, height))
        throw new Error('The light could not be drawn');
      const time = { timestamp: i / FPS, duration: 1 / FPS };
      const sample = light.transparent
        ? new VideoSample(pixels(gl, width, height), {
            ...time,
            format: 'RGBA',
            codedWidth: width,
            codedHeight: height,
          })
        : new VideoSample(canvas, time);
      // Waits while the encoder is behind, so frames never pile up in memory.
      await film.add(sample);
      sample.close();
      tell((i + 1) / frames);
    }
    // A graphics chip that gave up on the way drew black.
    if (gl.isContextLost()) throw new Error('The browser took the graphics chip away');
    await output.finalize();
    signal.throwIfAborted();
    const kind = light.transparent ? 'webm' : 'mp4';
    saveFile(new Blob([output.target.buffer!], { type: `video/${kind}` }), `rim-light-${width}x${height}.${kind}`);
  } finally {
    if (output.state !== 'finalized') await output.cancel();
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
