import { z } from "zod";
import { clipWindow } from "./listening-clips";

export type ClipPhrase = { text: string; start: number; end: number };
export const clipTimingInput = z.object({ id: z.string().uuid() });
export function clipPhraseWindow(marker: number, duration: number, index: number) {
  const window = clipWindow(marker, duration);
  const start = window.start + index * 5;
  if (!Number.isInteger(index) || index < 0 || index > 11 || start >= window.end) return null;
  return { start, end: Math.min(window.end, start + 5) };
}
export function clipPhraseAt(phrases: ClipPhrase[], position: number) {
  return phrases.findIndex(p => p.text.trim() && position >= p.start && position < p.end);
}
export async function clipAudioVersion(audioIdentity: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(audioIdentity));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
}

/** Only call from a browser event. Decode the small measured excerpt, never the full podcast. */
export async function clipTimingChunks(base64: string, audioStart: number, audioEnd: number, marker: number, duration: number) {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const context = new AudioContext();
  try {
    const buffer = await context.decodeAudioData(bytes.buffer);
    if (Math.abs(buffer.duration - (audioEnd - audioStart)) > 0.2)
      throw new Error("This recording could not be timed reliably.");
    const chunks: { index: number; file: File }[] = [];
    for (let index = 0; index < 12; index++) {
      const window = clipPhraseWindow(marker, duration, index);
      if (!window) break;
      const samples = new Float32Array(Math.round((window.end - window.start) * 16000));
      for (let i = 0; i < samples.length; i++) {
        const source = Math.floor((window.start - audioStart + i / 16000) * buffer.sampleRate);
        if (source < 0 || source >= buffer.length) throw new Error("The recording does not cover this clip.");
        let sample = 0;
        for (let c = 0; c < buffer.numberOfChannels; c++) sample += buffer.getChannelData(c)[source] ?? 0;
        samples[i] = sample / buffer.numberOfChannels;
      }
      chunks.push({ index, file: new File([pcmWav(samples)], "phrase.wav", { type: "audio/wav" }) });
    }
    return chunks;
  } finally { await context.close(); }
}

export function pcmWav(samples: Float32Array) {
  const bytes = new ArrayBuffer(44 + samples.length * 2), view = new DataView(bytes);
  const label = (at: number, text: string) => { for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i)); };
  label(0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true); label(8, "WAVE"); label(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  label(36, "data"); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i] ?? 0)) * 32767, true);
  return bytes;
}

export function validPhraseWav(bytes: ArrayBuffer, seconds: number) {
  if (bytes.byteLength < 44 || bytes.byteLength > 160100) return false;
  const view = new DataView(bytes);
  const text = (at: number, length: number) => String.fromCharCode(...new Uint8Array(bytes, at, length));
  return text(0, 4) === "RIFF" && text(8, 4) === "WAVE" && text(12, 4) === "fmt " && text(36, 4) === "data" &&
    view.getUint32(16, true) === 16 && view.getUint16(20, true) === 1 && view.getUint16(22, true) === 1 &&
    view.getUint32(24, true) === 16000 && view.getUint16(34, true) === 16 &&
    view.getUint32(40, true) === bytes.byteLength - 44 && Math.abs((bytes.byteLength - 44) / 32000 - seconds) < 0.002;
}