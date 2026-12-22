import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { TOTAL_DURATION } from './chapters';
import { GoogleFilmEngine, STAGE_H, STAGE_W } from './filmEngine';
import { computeSoundtrackEnergyAt, renderOfflineSoundtrackBuffer } from './soundtrack';

export interface Mp4ExportResult {
  blob: Blob;
  filename: string;
  format: 'mp4' | 'webm';
}

export interface Mp4ExportCallbacks {
  onProgress: (ratio: number, statusLabel: string) => void;
  signal: AbortSignal;
}

/**
 * Generates a real, universally playable 1080p 60fps H.264/AAC .mp4 file
 * directly in the browser using WebCodecs + mp4-muxer (faster than real time,
 * frame-accurate with zero dropped frames).
 */
export async function exportFilmToMp4WebCodecs(
  engine: GoogleFilmEngine,
  callbacks: Mp4ExportCallbacks
): Promise<Mp4ExportResult> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined'
  ) {
    throw new Error('WebCodecs VideoEncoder unavailable');
  }

  const fps = 60;
  const width = STAGE_W;
  const height = STAGE_H;
  const totalFrames = Math.ceil(TOTAL_DURATION * fps);
  const frameDurationUs = Math.round(1_000_000 / fps);

  // Pick best supported H.264 codec profile
  const candidateVideoCodecs = [
    'avc1.640028', // High Profile Level 4.0 (1080p60)
    'avc1.64002a', // High Profile Level 4.2
    'avc1.4d002a', // Main Profile Level 4.2
    'avc1.420028', // Baseline Level 4.0
    'avc1.42001f', // Baseline Level 3.1
  ];

  let chosenVideoCodec: string | null = null;
  for (const codec of candidateVideoCodecs) {
    try {
      const sup = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: 14_000_000,
        framerate: fps,
      });
      if (sup.supported) {
        chosenVideoCodec = codec;
        break;
      }
    } catch {
      // try next codec
    }
  }

  if (!chosenVideoCodec) {
    throw new Error('No H.264 VideoEncoder codec supported');
  }

  // Check optional AAC audio support
  let audioEnabled = false;
  const sampleRate = 48000;
  const channels = 2;
  if (typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
    try {
      const aSup = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        sampleRate,
        numberOfChannels: channels,
        bitrate: 192_000,
      });
      audioEnabled = Boolean(aSup.supported);
    } catch {
      audioEnabled = false;
    }
  }

  callbacks.onProgress(0.02, 'Synthesizing stereo soundtrack');
  const audioBuffer = audioEnabled
    ? await renderOfflineSoundtrackBuffer(TOTAL_DURATION, sampleRate)
    : null;

  if (callbacks.signal.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
    },
    audio: audioEnabled
      ? {
          codec: 'aac',
          numberOfChannels: channels,
          sampleRate,
        }
      : undefined,
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: chosenVideoCodec,
    width,
    height,
    bitrate: 14_000_000,
    framerate: fps,
    avc: { format: 'avc' },
  });

  let audioEncoder: AudioEncoder | null = null;
  if (audioEnabled && audioBuffer) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels: channels,
      bitrate: 192_000,
    });

    // Encode entire stereo soundtrack in planar f32 chunks
    const left = audioBuffer.getChannelData(0);
    const right = audioBuffer.getChannelData(1);
    const chunkSize = 1024;
    for (let offset = 0; offset < audioBuffer.length; offset += chunkSize) {
      if (encoderError) throw encoderError;
      if (callbacks.signal.aborted) {
        videoEncoder.close();
        audioEncoder.close();
        throw new DOMException('Export cancelled', 'AbortError');
      }
      const frames = Math.min(chunkSize, audioBuffer.length - offset);
      const planar = new Float32Array(frames * channels);
      planar.set(left.subarray(offset, offset + frames), 0);
      planar.set(right.subarray(offset, offset + frames), frames);

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frames,
        numberOfChannels: channels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }
  }

  // Dedicated offscreen 1920x1080 rendering canvas
  const offCanvas = document.createElement('canvas');
  offCanvas.width = width;
  offCanvas.height = height;
  const ctx = offCanvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not initialize offscreen canvas');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Render & encode every single frame cleanly
  for (let i = 0; i < totalFrames; i++) {
    if (encoderError) {
      videoEncoder.close();
      audioEncoder?.close();
      throw encoderError;
    }
    if (callbacks.signal.aborted) {
      videoEncoder.close();
      audioEncoder?.close();
      throw new DOMException('Export cancelled', 'AbortError');
    }

    const filmTime = i / fps;
    engine.render(ctx, filmTime, computeSoundtrackEnergyAt(filmTime));

    const timestampUs = i * frameDurationUs;
    const frame = new VideoFrame(offCanvas, {
      timestamp: timestampUs,
      duration: frameDurationUs,
    });

    videoEncoder.encode(frame, { keyFrame: i % 120 === 0 });
    frame.close();

    // Throttle queue pressure so memory stays low on 1080p60 encodes
    while (videoEncoder.encodeQueueSize > 12) {
      if (encoderError) throw encoderError;
      await new Promise((r) => setTimeout(r, 4));
    }

    if (i % 15 === 0 || i === totalFrames - 1) {
      const ratio = 0.08 + ((i + 1) / totalFrames) * 0.88;
      callbacks.onProgress(
        ratio,
        `Encoding MP4 frame ${i + 1} / ${totalFrames}`
      );
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  if (encoderError) throw encoderError;

  callbacks.onProgress(0.97, 'Finalizing MP4 container');
  await videoEncoder.flush();
  videoEncoder.close();

  if (audioEncoder) {
    await audioEncoder.flush();
    audioEncoder.close();
  }

  muxer.finalize();
  const { buffer } = target;
  const blob = new Blob([buffer], { type: 'video/mp4' });
  callbacks.onProgress(1, 'Complete');

  return {
    blob,
    filename: 'google-30-years-of-curiosity.mp4',
    format: 'mp4',
  };
}

/**
 * Picks the best MediaRecorder fallback MIME type (prefers native MP4 when supported).
 */
export function pickMediaRecorderMime(): { mimeType: string; format: 'mp4' | 'webm' } {
  const candidates: Array<{ mimeType: string; format: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', format: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', format: 'mp4' },
    { mimeType: 'video/mp4', format: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', format: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', format: 'webm' },
    { mimeType: 'video/webm', format: 'webm' },
  ];
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', format: 'webm' };
  }
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: '', format: 'webm' };
}
