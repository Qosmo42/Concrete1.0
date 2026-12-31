/**
 * Original Web Audio API harmonic chime synthesizer for Open Sky voice transitions.
 * Produces clean, soft tones locally in memory without shipping binary audio assets.
 */
export function playOpenSkyChime(kind: "start" | "end" | "stop"): void {
  if (typeof window === "undefined") return;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      kind === "start"
        ? [523.25, 659.25, 783.99] // C5 -> E5 -> G5 gentle ascending triad
        : kind === "end"
          ? [659.25, 523.25] // E5 -> C5 gentle descending cadence
          : [440, 349.23]; // A4 -> F4 crisp stop cue

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.065);

      const start = now + idx * 0.065;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 650);
  } catch {
    // Audio feedback is non-critical; ignore autoplay or device errors
  }
}
