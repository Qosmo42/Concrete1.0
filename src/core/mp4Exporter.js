/**
 * Deterministic in-browser MP4 exporter using WebCodecs (`VideoEncoder` + optional `AudioEncoder`)
 * and `mp4-muxer`. Zero backend, frame-accurate stepping, composites the Track Card HUD directly
 * onto every exported frame when HUD is enabled.
 */

import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { formatTime } from '@monquixote/music-viz';
import { createRouteScratch, evaluateRoutes } from './routeEvaluator.js';

const H264_CANDIDATES = [
  'avc1.64002a', // High Profile Level 4.2 (1080p60)
  'avc1.640028', // High Profile Level 4.0 (1080p30)
  'avc1.4d002a', // Main Profile Level 4.2
  'avc1.4d001f', // Main Profile Level 3.1 (720p30)
  'avc1.42001f', // Baseline Level 3.1
];

export function isWebCodecsSupported() {
  return typeof VideoEncoder === 'function' && typeof VideoFrame === 'function';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pickSupportedVideoConfig(width, height, fps, bitrate) {
  for (const codec of H264_CANDIDATES) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (res.supported) {
        return {
          codec: res.config?.codec || codec,
          width,
          height,
          bitrate,
          framerate: fps,
        };
      }
    } catch {
      // try next candidate
    }
  }
  throw new Error('This browser does not support WebCodecs H.264 video encoding at the requested resolution.');
}

async function prepareStereoAudio(audioBlob, startSec, durationSec) {
  if (!audioBlob || typeof AudioEncoder !== 'function' || typeof AudioData !== 'function') {
    return null;
  }
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const raw = await audioBlob.arrayBuffer();
    const decoded = await ac.decodeAudioData(raw);
    const sampleRate = decoded.sampleRate;
    const cfg = {
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate,
      bitrate: 192_000,
    };
    const sup = await AudioEncoder.isConfigSupported(cfg).catch(() => ({ supported: false }));
    if (!sup.supported) return null;

    const startSample = Math.max(0, Math.floor(startSec * sampleRate));
    const endSample = Math.min(decoded.length, Math.ceil((startSec + durationSec) * sampleRate));
    const totalSamples = Math.max(0, endSample - startSample);
    if (totalSamples === 0) return null;

    const srcL = decoded.getChannelData(0);
    const srcR = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : srcL;
    return {
      sampleRate,
      totalSamples,
      left: srcL.slice(startSample, endSample),
      right: srcR.slice(startSample, endSample),
      config: cfg,
    };
  } catch {
    return null;
  } finally {
    await ac.close().catch(() => {});
  }
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawHudOnCanvas(ctx, width, height, { t, duration, timeInfo, master, hudMeta, theme }) {
  if (!hudMeta?.visible) return;
  const s = width / 1920;
  const padX = 24 * s;
  const padY = 16 * s;
  const eqW = 196 * s;
  const eqH = 52 * s;
  const leftW = 300 * s;
  const gap = 20 * s;
  const cardW = padX * 2 + leftW + gap + eqW;
  const cardH = 98 * s;
  const cardX = 40 * s;
  const cardY = height - 38 * s - cardH;

  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 12 * s);
  ctx.fillStyle = 'rgba(7, 11, 24, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = Math.max(1, 1.5 * s);
  ctx.stroke();

  // Status dot + topline
  const lx = cardX + padX;
  const ly = cardY + padY + 9 * s;
  ctx.fillStyle = theme.accent2 || '#ff2a5f';
  ctx.beginPath();
  ctx.arc(lx + 4 * s, ly - 3.5 * s, 4 * s, 0, Math.PI * 2);
  ctx.fill();

  const barStr = timeInfo ? String(timeInfo.bar).padStart(3, '0') : '001';
  const secStr = timeInfo?.section ? String(timeInfo.section).toUpperCase() : 'INTRO';
  const artistStr = String(hudMeta.artist || 'MONQUIXOTE').toUpperCase();
  ctx.font = `700 ${Math.round(12 * s)}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = theme.accent || '#00f5ff';
  const topLeft = `${artistStr}  //  `;
  ctx.fillText(topLeft, lx + 14 * s, ly);
  const offsetW = ctx.measureText(topLeft).width;
  ctx.fillStyle = theme.accent2 || '#ff2a5f';
  ctx.fillText(`BAR ${barStr} • ${secStr}`, lx + 14 * s + offsetW, ly);

  // Title
  ctx.font = `800 ${Math.round(24 * s)}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = '#eef2ff';
  ctx.fillText(hudMeta.title || 'Untitled', lx, ly + 31 * s, leftW);

  // Progress bar + timestamp
  const pct = duration > 0 ? Math.max(0, Math.min(1, t / duration)) : 0;
  const timeText = `${formatTime(t)} / ${formatTime(duration)}`;
  ctx.font = `600 ${Math.round(12 * s)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const timeW = ctx.measureText(timeText).width;
  const trackW = leftW - timeW - 12 * s;
  const trackY = ly + 46 * s;
  drawRoundedRect(ctx, lx, trackY, trackW, 5 * s, 2.5 * s);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fill();
  if (pct > 0.002) {
    drawRoundedRect(ctx, lx, trackY, Math.max(4 * s, trackW * pct), 5 * s, 2.5 * s);
    const pg = ctx.createLinearGradient(lx, 0, lx + trackW, 0);
    pg.addColorStop(0, theme.accent || '#00f5ff');
    pg.addColorStop(1, theme.accent2 || '#ff2a5f');
    ctx.fillStyle = pg;
    ctx.fill();
  }
  ctx.fillStyle = '#98a2bd';
  ctx.fillText(timeText, lx + trackW + 12 * s, trackY + 6 * s);

  // Divider + 16-band EQ
  const divX = lx + leftW + gap * 0.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = Math.max(1, s);
  ctx.beginPath();
  ctx.moveTo(divX, cardY + padY);
  ctx.lineTo(divX, cardY + cardH - padY);
  ctx.stroke();

  const eqX = lx + leftW + gap;
  const eqY = cardY + (cardH - eqH) * 0.5;
  const bands = master?.bands;
  if (bands && bands.length > 0) {
    const peaks = master.peakBands || bands;
    const count = bands.length;
    const bGap = 3 * s;
    const bw = (eqW - bGap * (count - 1)) / count;
    const eg = ctx.createLinearGradient(0, eqY + eqH, 0, eqY);
    eg.addColorStop(0, theme.accent || '#00f5ff');
    eg.addColorStop(1, theme.accent2 || '#ff2a5f');
    for (let i = 0; i < count; i++) {
      const v = Math.max(0.05, Math.min(1, bands[i] || 0));
      const p = Math.max(v, Math.min(1, peaks[i] || v));
      const bh = v * (eqH - 4 * s);
      const bx = eqX + i * (bw + bGap);
      ctx.fillStyle = eg;
      ctx.fillRect(bx, eqY + eqH - bh, bw, bh);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx, Math.max(eqY, eqY + eqH - p * (eqH - 4 * s) - 2 * s), bw, Math.max(1.5, 2 * s));
    }
  }
  ctx.restore();
}

export async function exportMp4({
  stage,
  engine,
  beatClock,
  preset,
  routes,
  audioBlob,
  duration,
  width = 1920,
  height = 1080,
  fps = 60,
  bitrate = 12_000_000,
  startSec = 0,
  durationSec = null,
  signal,
  onProgress,
}) {
  if (!isWebCodecsSupported()) {
    throw new Error('WebCodecs VideoEncoder is unavailable in this browser. Try Chrome, Edge, or Safari 16.4+.');
  }

  const exportDur = Math.max(0.5, Math.min(duration - startSec, durationSec ?? (duration - startSec)));
  const totalFrames = Math.max(1, Math.round(exportDur * fps));

  onProgress?.({ phase: 'init', frame: 0, totalFrames, fps: 0, etaSec: 0, label: 'Probing hardware encoder…' });

  const videoConfig = await pickSupportedVideoConfig(width, height, fps, bitrate);
  const audioInfo = await prepareStereoAudio(audioBlob, startSec, exportDur);
  const hasAudio = Boolean(audioInfo);

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: {
      codec: 'avc',
      width,
      height,
    },
    audio: hasAudio
      ? {
          codec: 'aac',
          numberOfChannels: 2,
          sampleRate: audioInfo.sampleRate,
        }
      : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encodeError = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err;
    },
  });
  videoEncoder.configure(videoConfig);

  let audioEncoder = null;
  if (hasAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encodeError = err;
      },
    });
    audioEncoder.configure(audioInfo.config);
  }

  // Offscreen composite canvas (WebGL stage + HUD overlay)
  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = width;
  compositeCanvas.height = height;
  const compCtx = compositeCanvas.getContext('2d', { alpha: false });
  const glCanvas = stage.getCanvas();
  const hudMeta = stage.getHudMeta();
  const theme = stage.getTheme();

  const routeScratch = createRouteScratch(preset);
  const startWall = performance.now();

  stage.setExportSize(width, height);
  try {
    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) {
        throw new DOMException('Export cancelled', 'AbortError');
      }
      if (encodeError) throw encodeError;

      const t = startSec + f / fps;
      const timeInfo = beatClock.getTimeInfo(t);
      const master = engine.getMaster(t);
      const evaluated = evaluateRoutes(engine, preset, routes, t, routeScratch, { timeInfo, master });

      stage.renderFrame(
        t,
        { engine, values: evaluated.values, smooth: evaluated.smooth, notes: evaluated.notes, wave: evaluated.waves, master, timeInfo },
        duration
      );
      compCtx.drawImage(glCanvas, 0, 0, width, height);
      drawHudOnCanvas(compCtx, width, height, { t, duration, timeInfo, master, hudMeta, theme });

      const timestamp = Math.round((f / fps) * 1_000_000);
      const frameDur = Math.round((1 / fps) * 1_000_000);
      const vf = new VideoFrame(compositeCanvas, { timestamp, duration: frameDur });
      videoEncoder.encode(vf, { keyFrame: f % (fps * 2) === 0 });
      vf.close();

      while (videoEncoder.encodeQueueSize > 8) {
        if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
        await sleep(4);
      }

      if (f % 4 === 0 || f === totalFrames - 1) {
        const elapsed = Math.max(0.05, (performance.now() - startWall) / 1000);
        const curFps = (f + 1) / elapsed;
        const etaSec = (totalFrames - (f + 1)) / Math.max(0.1, curFps);
        onProgress?.({
          phase: 'video',
          frame: f + 1,
          totalFrames,
          fps: curFps,
          etaSec,
          label: `Frame ${f + 1} / ${totalFrames} • ${curFps.toFixed(1)} fps • ETA ${Math.ceil(etaSec)}s`,
        });
        await sleep(0);
      }
    }

    onProgress?.({ phase: 'finalize', frame: totalFrames, totalFrames, fps: 0, etaSec: 0, label: 'Flushing video encoder…' });
    await videoEncoder.flush();

    if (hasAudio && audioEncoder) {
      onProgress?.({ phase: 'audio', frame: totalFrames, totalFrames, fps: 0, etaSec: 0, label: 'Encoding stereo AAC audio…' });
      const chunkSize = 4096;
      const sr = audioInfo.sampleRate;
      const total = audioInfo.totalSamples;
      const planar = new Float32Array(chunkSize * 2);

      for (let off = 0; off < total; off += chunkSize) {
        if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
        const count = Math.min(chunkSize, total - off);
        const buf = count === chunkSize ? planar : new Float32Array(count * 2);
        buf.set(audioInfo.left.subarray(off, off + count), 0);
        buf.set(audioInfo.right.subarray(off, off + count), count);

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: sr,
          numberOfFrames: count,
          numberOfChannels: 2,
          timestamp: Math.round((off / sr) * 1_000_000),
          data: buf,
        });
        audioEncoder.encode(audioData);
        audioData.close();
        if (audioEncoder.encodeQueueSize > 16) await sleep(2);
      }
      await audioEncoder.flush();
    }

    if (encodeError) throw encodeError;
    muxer.finalize();
    const blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
    return { blob, frameCount: totalFrames, hasAudio, width, height, fps };
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {}
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {}
    stage.restoreResponsiveSize();
  }
}
