// Classic spectrum bars, mirrored from the center, with peak caps that fall slowly.
export default {
  name: "Bars",
  author: "loopscope",
  description: "Spectrum bars from bass in the middle to treble at the edges.",
  settings: {
    bars: { type: "range", label: "Bars", min: 16, max: 64, step: 1, default: 48 },
    gap: { type: "range", label: "Gap", min: 0, max: 0.8, step: 0.05, default: 0.35 },
    mirror: { type: "toggle", label: "Mirror", default: true },
    caps: { type: "toggle", label: "Peak caps", default: true },
  },

  draw(ctx, frame) {
    const { width, height, spectrum, settings, state } = frame;
    const n = Math.round(settings.bars);
    if (!state.peaks || state.peaks.length !== n) state.peaks = new Float32Array(n);

    const half = settings.mirror ? width / 2 : width;
    const slot = half / n, barW = slot * (1 - settings.gap);
    const base = height * 0.86, maxH = height * 0.72;

    for (let i = 0; i < n; i++) {
      // several spectrum bands per bar when there are fewer bars than bands
      const a = Math.floor((i / n) * spectrum.length), b = Math.max(a + 1, Math.floor(((i + 1) / n) * spectrum.length));
      let v = 0;
      for (let k = a; k < b; k++) v = Math.max(v, spectrum[k]);
      state.peaks[i] = Math.max(v, state.peaks[i] - frame.dt * 0.5);

      const h = Math.max(2, v * maxH), ph = state.peaks[i] * maxH;
      const xs = settings.mirror ? [width / 2 + i * slot, width / 2 - (i + 1) * slot] : [i * slot];
      for (const x0 of xs) {
        const x = x0 + (slot - barW) / 2;
        ctx.fillStyle = frame.color(v > 0.85 ? "accent" : "primary", 0.35 + v * 0.65);
        ctx.fillRect(x, base - h, barW, h);
        if (settings.caps) {
          ctx.fillStyle = frame.color("accent");
          ctx.fillRect(x, base - ph - 6, barW, 3);
        }
        // soft reflection
        ctx.fillStyle = frame.color("primary", 0.08 + v * 0.08);
        ctx.fillRect(x, base + 4, barW, h * 0.18);
      }
    }
  },
};
