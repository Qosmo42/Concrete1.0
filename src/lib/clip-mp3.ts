/** MPEG Layer III frames carry their own clock, including variable-bitrate recordings. */
export function mp3Frame(bytes: Uint8Array, at: number) {
  const a = bytes[at] ?? 0, b = bytes[at + 1] ?? 0, c = bytes[at + 2] ?? 0, d = bytes[at + 3] ?? 0;
  if (a !== 255 || (b & 224) !== 224 || ((b >> 1) & 3) !== 1) return null;
  const version = (b >> 3) & 3, rate = (c >> 2) & 3, bitrateIndex = c >> 4;
  if (version === 1 || rate === 3 || bitrateIndex === 0 || bitrateIndex === 15) return null;
  const bitrate = (version === 3 ? [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320] : [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[bitrateIndex] ?? 0;
  const sampleRate = ([44100,48000,32000][rate] ?? 0) / (version === 3 ? 1 : version === 2 ? 2 : 4);
  const length = Math.floor((version === 3 ? 144000 : 72000) * bitrate / sampleRate) + ((c >> 1) & 1);
  const side = version === 3 ? ((d >> 6) === 3 ? 17 : 32) : ((d >> 6) === 3 ? 9 : 17);
  const tagAt = at + 4 + ((b & 1) ? 0 : 2) + side;
  const tag = String.fromCharCode(...bytes.slice(tagAt, tagAt + 4));
  return { length, seconds: (version === 3 ? 1152 : 576) / sampleRate, metadata: tag === "Xing" || tag === "Info" };
}

/** Streams from the beginning but retains only the clip; stops after its last frame. */
export async function readTimedMp3(stream: ReadableStream<Uint8Array>, start: number, end: number, maxRead = 64 * 1024 * 1024) {
  const reader = stream.getReader();
  let buffer: Uint8Array = new Uint8Array(), read = 0, clock = 0, skip = 0, first = true;
  let audioStart: number | null = null, audioEnd = 0, kept = 0;
  const pieces: Uint8Array[] = [];
  const from = Math.max(0, start - 1), to = end + 0.1;
  try {
    while (clock < to) {
      const next = await reader.read(); if (next.done) break;
      read += next.value.length;
      if (read > maxRead) throw new Error("Recording too large to time safely.");
      const joined = new Uint8Array(buffer.length + next.value.length); joined.set(buffer); joined.set(next.value, buffer.length); buffer = joined;
      let at = 0;
      if (first) {
        if (buffer.length < 10) continue;
        first = false;
        if (String.fromCharCode(...buffer.slice(0, 3)) === "ID3") {
          skip = 10 + ((buffer[6] ?? 0) & 127) * 2097152 + ((buffer[7] ?? 0) & 127) * 16384 + ((buffer[8] ?? 0) & 127) * 128 + ((buffer[9] ?? 0) & 127) + (((buffer[5] ?? 0) & 16) ? 10 : 0);
          if (skip > 1024 * 1024) throw new Error("Recording metadata too large.");
        }
      }
      if (skip) { const count = Math.min(skip, buffer.length); at += count; skip -= count; }
      while (!skip && at + 4 <= buffer.length && clock < to) {
        const frame = mp3Frame(buffer, at);
        if (!frame) { at++; continue; }
        if (at + frame.length > buffer.length) break;
        if (!frame.metadata) {
          if (clock >= from) {
            audioStart ??= clock;
            pieces.push(buffer.slice(at, at + frame.length)); kept += frame.length;
            if (kept > 4 * 1024 * 1024) throw new Error("Clip excerpt too large.");
            audioEnd = clock + frame.seconds;
          }
          clock += frame.seconds;
        }
        at += frame.length;
      }
      buffer = buffer.slice(at);
    }
  } finally { await reader.cancel().catch(() => {}); }
  if (audioStart === null || audioStart > start || audioEnd < end - 0.05) return null;
  const bytes = new Uint8Array(kept); let at = 0;
  for (const piece of pieces) { bytes.set(piece, at); at += piece.length; }
  return { bytes, audioStart, audioEnd };
}