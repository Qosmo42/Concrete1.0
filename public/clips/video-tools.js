import * as M from "./media.js";
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const lengthOf = (parts) => parts.reduce((n, [a, b]) => n + b - a, 0);
export function partsFor(start, end, levels, minPause, limit) {
  if (!levels?.length) return [[start, end]];
  const keep = [];
  const threshold = Math.pow(10, limit / 20);
  let quiet = null,
    head = start;
  for (let i = Math.ceil(start * 50); i <= Math.ceil(end * 50); i++) {
    if (i / 50 < end && levels[i] < threshold) {
      if (quiet === null) quiet = i / 50;
    } else if (quiet !== null) {
      const t = Math.min(end, i / 50);
      if (t - quiet >= minPause) {
        if (quiet - head > 0.04) keep.push([head, quiet + 0.1]);
        head = Math.min(end, t - 0.1);
        if (t === end) head = end;
      }
      quiet = null;
    }
  }
  if (end - head > 0.04) keep.push([head, end]);
  return lengthOf(keep) > 0.1 ? keep : [[start, end]];
}
export async function openInput(file) {
  const input = new M.Input({
    source: new M.BlobSource(file),
    formats: M.ALL_FORMATS,
  });
  const [video, audio] = await Promise.all([
    input.getPrimaryVideoTrack(),
    input.getPrimaryAudioTrack(),
  ]);
  if (!video || !(await video.canDecode()))
    throw Error(
      "تعذّر فك ترميز الفيديو. جرّب MP4 بترميز H.264 في Chrome حديث.",
    );
  const origin = Math.max(0, await input.getFirstTimestamp());
  return { input, video, audio, origin };
}
export async function analyze(src, duration, progress) {
  if (!src.audio) return null;
  if (!(await src.audio.canDecode()))
    throw Error("متصفحك لا يدعم تحليل الصوت في الملف ده.");
  const n = Math.ceil(duration * 50),
    values = new Float32Array(n),
    counts = new Uint32Array(n);
  let lastTime = 0;
  for await (const { buffer, timestamp } of new M.AudioBufferSink(
    src.audio,
  ).buffers()) {
    const base = (timestamp - src.origin) * 50;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const channel = buffer.getChannelData(c);
      for (let i = 0; i < channel.length; i += 4) {
        const k = Math.floor(base + (i * 50) / buffer.sampleRate);
        if (k >= 0 && k < n) {
          values[k] += channel[i] * channel[i];
          counts[k]++;
        }
      }
    }
    if (timestamp - lastTime > 5) {
      lastTime = timestamp;
      progress(Math.min(99, Math.round((timestamp * 100) / duration)));
    }
  }
  let peak = 0;
  for (let i = 0; i < n; i++) {
    values[i] = Math.sqrt(values[i] / (counts[i] || 1));
    peak = Math.max(peak, values[i]);
  }
  return peak > 0.00001 ? values : null;
}
export async function strip(src, duration, el) {
  const ctx = el.getContext("2d"),
    count = Math.min(32, Math.max(10, Math.ceil(el.clientWidth / 46)));
  el.width = count * 82;
  el.height = 100;
  const sink = new M.CanvasSink(src.video, {
    width: 82,
    height: 100,
    fit: "cover",
    poolSize: 2,
  });
  let n = 0;
  for await (const frame of sink.canvasesAtTimestamps(
    Array.from(
      { length: count },
      (_, i) => src.origin + (duration * (i + 0.45)) / count,
    ),
  )) {
    if (frame) ctx.drawImage(frame.canvas, n * 82, 0, 82, 100);
    n++;
  }
}
export function dimensions(aspect, short) {
  const long = short === 480 ? 854 : (short * 16) / 9;
  return aspect === "1:1"
    ? [short, short]
    : aspect === "9:16"
      ? [short, long]
      : [long, short];
}
export function paint(canvas, source, p) {
  if (!source) return;
  const w = canvas.width,
    h = canvas.height,
    u = Math.min(w, h),
    ctx = canvas.getContext("2d", { alpha: false });
  const sw = source.videoWidth || source.width,
    sh = source.videoHeight || source.height;
  if (!sw || !sh) return;
  const cover = Math.max(w / sw, h / sh),
    contain = Math.min(w / sw, h / sh);
  ctx.fillStyle = "#111";
  ctx.fillRect(0, 0, w, h);
  const layer = (s, pos) =>
    ctx.drawImage(
      source,
      (w - sw * s) * pos,
      (h - sh * s) * pos,
      sw * s,
      sh * s,
    );
  if (p.fit === "blur" && cover > contain * 1.002) {
    ctx.save();
    ctx.filter = "blur(" + u * 0.03 + "px) brightness(.55)";
    layer(cover * 1.22, 0.5);
    ctx.restore();
    layer(contain, 0.5);
  } else layer(cover, p.offset / 100);
  const lines = p.caption
    .trim()
    .split(/\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 2);
  if (lines.length) {
    let size = (p.font * u) / 100;
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.font = "850 " + size + "px Alex,Arial";
    size *= Math.min(
      1,
      (w * 0.82) / Math.max(1, ...lines.map((t) => ctx.measureText(t).width)),
    );
    ctx.font = "850 " + size + "px Alex,Arial";
    const gap = size * 1.49,
      half = ((lines.length - 1) * gap) / 2 + size * 0.88;
    const y = clamp((p.y * h) / 100, half, h - half);
    ctx.translate(w * 0.5, y);
    if (p.style === "highlight") ctx.rotate(-0.04);
    lines.forEach((line, i) => {
      ctx.save();
      ctx.direction = /[\u0600-\u06ff]/.test(line) ? "rtl" : "ltr";
      ctx.translate(0, (i - (lines.length - 1) / 2) * gap);
      const box = p.style === "box",
        pop = p.style === "highlight" && i === lines.length - 1;
      if (box || pop) {
        const width = ctx.measureText(line).width + 0.62 * size;
        ctx.fillStyle = pop ? p.color : "#0b0b10d9";
        ctx.beginPath();
        ctx.roundRect(
          -width / 2,
          -size * 0.69,
          width,
          size * 1.38,
          size * 0.15,
        );
        ctx.fill();
      } else {
        ctx.shadowColor = "#000b";
        ctx.shadowBlur = size * 0.13;
        ctx.shadowOffsetY = size * 0.06;
      }
      ctx.fillStyle = pop
        ? "#101311"
        : p.style === "highlight"
          ? "#fff"
          : p.color;
      ctx.fillText(line, 0, size * 0.025);
      ctx.restore();
    });
    ctx.restore();
  }
  if (p.logo) {
    const s = (p.size * u) / 100 / Math.max(p.logo.width, p.logo.height),
      lw = s * p.logo.width,
      lh = s * p.logo.height;
    const pad = u * 0.05;
    ctx.save();
    ctx.globalAlpha = 1 - p.opacity / 100;
    ctx.drawImage(
      p.logo,
      p.pos[1] === "r" ? w - pad - lw : pad,
      p.pos[0] === "t" ? pad : h - pad - lh,
      lw,
      lh,
    );
    ctx.restore();
  }
}
export async function formatFor(src, w, h) {
  const a = src.audio;
  if (a && !(await a.canDecode()))
    throw Error("لا يمكن تصدير الصوت من هذا الملف. جرّب فيديو MP4 بصوت AAC.");
  const rate = a ? await a.getSampleRate() : 48000,
    channels = a ? Math.min(2, await a.getNumberOfChannels()) : 1;
  for (const [vcodec, acodec, ext] of [
    ["avc", "aac", "mp4"],
    ["vp9", "opus", "webm"],
    ["vp8", "opus", "webm"],
  ]) {
    if (
      (await M.canEncodeVideo(vcodec, { width: w, height: h })) &&
      (!a ||
        (await M.canEncodeAudio(acodec, {
          numberOfChannels: channels,
          sampleRate: rate,
        })))
    )
      return { vcodec, acodec, ext, rate, channels };
  }
  throw Error(
    "التصدير غير متاح بالإعدادات دي. استخدم إصدار حديث من Chrome أو اختار دقة أقل.",
  );
}
export async function encode(src, parts, p, quality, format, progress, abort) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = dimensions(p.aspect, quality);
  const { ext, vcodec, acodec, rate, channels } = format;
  const target = new M.BufferTarget();
  const output = new M.Output({
    target,
    format:
      ext === "mp4"
        ? new M.Mp4OutputFormat({ fastStart: "in-memory" })
        : new M.WebMOutputFormat(),
  });
  const stream = new M.CanvasSource(canvas, {
    codec: vcodec,
    bitrate: quality >= 1080 ? 7e6 : quality >= 720 ? 3800000 : 1750000,
    keyFrameInterval: 2,
  });
  const audio = src.audio
    ? new M.AudioBufferSource({ codec: acodec, bitrate: 128000 })
    : null;
  const fps = 25;
  output.addVideoTrack(stream, { frameRate: fps });
  if (audio) output.addAudioTrack(audio);
  await output.start();
  const length = lengthOf(parts);
  const stop = () => {
    if (abort.aborted) throw new DOMException("cancelled", "AbortError");
  };
  try {
    const starts = [];
    let off = 0;
    for (const [a, b] of parts) {
      starts.push(off);
      off += b - a;
    }
    const frameTimes = [],
      total = Math.ceil(length * fps);
    let k = 0;
    for (let i = 0; i < total; i++) {
      while (k + 1 < parts.length && i / fps >= starts[k + 1]) k++;
      frameTimes.push(src.origin + parts[k][0] + i / fps - starts[k]);
    }
    const sink = new M.CanvasSink(src.video, { poolSize: 3 });
    let i = 0;
    for await (const frame of sink.canvasesAtTimestamps(frameTimes)) {
      stop();
      if (frame) paint(canvas, frame.canvas, p);
      else if (!i) {
        const first = await sink.getCanvas(
          Math.min(frameTimes[0] + 0.1, frameTimes.at(-1)),
        );
        if (first) paint(canvas, first.canvas, p);
      }
      await stream.add(i / fps, Math.min(length - i / fps, 1 / fps));
      i++;
      if (i % 4 === 0) progress((i / total) * (audio ? 0.86 : 0.98));
    }
    stream.close();
    stop();
    if (audio) {
      const asink = new M.AudioBufferSink(src.audio);
      let written = 0;
      async function silence(until) {
        while (until - written > 0) {
          stop();
          const n = Math.min(rate, until - written);
          await audio.add(
            new AudioBuffer({
              sampleRate: rate,
              numberOfChannels: channels,
              length: n,
            }),
          );
          written += n;
        }
      }
      for (let j = 0; j < parts.length; j++) {
        const [a, b] = parts[j],
          start = a + src.origin,
          end = b + src.origin;
        const last = Math.round((starts[j] + b - a) * rate);
        for await (const sample of asink.buffers(start, end)) {
          stop();
          const buf = sample.buffer,
            at = Math.round((starts[j] + sample.timestamp - start) * rate);
          await silence(Math.min(at, last));
          const left = Math.max(0, written - at),
            n = Math.min(buf.length - left, last - written);
          if (n <= 0) continue;
          const out = new AudioBuffer({
            sampleRate: rate,
            numberOfChannels: channels,
            length: n,
          });
          for (let c = 0; c < channels; c++)
            out.copyToChannel(
              buf.getChannelData(c).subarray(left, left + n),
              c,
            );
          await audio.add(out);
          written += n;
          if (written % (rate / 2) < n)
            progress(0.86 + (0.13 * written) / (rate * length));
        }
        await silence(last);
      }
      audio.close();
    }
    stop();
    await output.finalize();
    return new Blob([target.buffer], { type: "video/" + ext });
  } catch (e) {
    try {
      await output.cancel();
    } catch {}
    throw e;
  }
}
