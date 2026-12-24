import { describe, expect, it } from "vitest";
import { clipAudioVersion, clipPhraseAt, clipPhraseWindow, pcmWav, validPhraseWav } from "@/lib/clip-timing";
import { readTimedMp3, mp3Frame } from "@/lib/clip-mp3";

describe("Measured clip timing", () => {
  it("anchors phrases to the saved replay window, without playback-speed scaling", () => {
    expect(clipPhraseWindow(21.032, 2699, 0)).toEqual({ start: 6.032, end: 11.032 });
    expect(clipPhraseWindow(21.032, 2699, 8)).toEqual({ start: 46.032, end: 51.032 });
    expect(clipPhraseWindow(21.032, 2699, 9)).toBeNull();
    expect(clipPhraseWindow(5, 600, 0)).toEqual({ start: 0, end: 5 });
    expect(clipPhraseWindow(590, 600, 4)).toEqual({ start: 595, end: 600 });
  });
  it("highlights the measured phrase when seeking forward or backward and nothing during silence", () => {
    const phrases = [{ text: "First thought", start: 6, end: 11 }, { text: "", start: 11, end: 16 }, { text: "Another thought", start: 16, end: 21 }];
    expect(clipPhraseAt(phrases, 7)).toBe(0);
    expect(clipPhraseAt(phrases, 18)).toBe(2);
    expect(clipPhraseAt(phrases, 7)).toBe(0);
    expect(clipPhraseAt(phrases, 12)).toBe(-1);
    expect(clipPhraseAt(phrases, 21)).toBe(-1);
  });
  it("checks actual PCM length and format before transcription", () => {
    const wav = pcmWav(new Float32Array(5 * 16000));
    expect(validPhraseWav(wav, 5)).toBe(true);
    expect(validPhraseWav(wav, 4)).toBe(false);
    expect(validPhraseWav(new ArrayBuffer(44), 5)).toBe(false);
    new DataView(wav).setUint32(24, 44100, true);
    expect(validPhraseWav(wav, 5)).toBe(false);
  });
  it("keeps recording identity stable across signed URL renewal and different after a remake", async () => {
    expect(await clipAudioVersion("owner/attempt-a.mp3")).toBe(await clipAudioVersion("owner/attempt-a.mp3"));
    expect(await clipAudioVersion("owner/attempt-b.mp3")).not.toBe(await clipAudioVersion("owner/attempt-a.mp3"));
  });
  it("walks real frame clocks even when MP3 bitrate varies and headers straddle stream chunks", async () => {
    const frames: Uint8Array[] = [];
    for (let i = 0; i < 250; i++) {
      const header = new Uint8Array([255,251,i % 2 ? 80 : 144,0]);
      const frame = mp3Frame(header, 0)!;
      const bytes = new Uint8Array(frame.length); bytes.set(header); frames.push(bytes);
    }
    const full = new Uint8Array(frames.reduce((sum, frame) => sum + frame.length, 0));
    let at = 0; for (const frame of frames) { full.set(frame, at); at += frame.length; }
    const stream = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < full.length; i += 317) c.enqueue(full.slice(i, i + 317)); c.close(); } });
    const excerpt = await readTimedMp3(stream, 2, 4);
    expect(excerpt).not.toBeNull();
    expect(excerpt!.audioStart).toBeCloseTo(Math.ceil(1 / (1152 / 44100)) * (1152 / 44100));
    expect(excerpt!.audioEnd).toBeGreaterThanOrEqual(4);
    expect(excerpt!.bytes.length).toBeLessThan(full.length);
  });
  it("refuses incomplete recordings and byte-limit overflow instead of guessing", async () => {
    const stream = () => new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(1000)); c.close(); } });
    expect(await readTimedMp3(stream(), 2, 4)).toBeNull();
    await expect(readTimedMp3(stream(), 2, 4, 10)).rejects.toThrow("too large");
  });
});