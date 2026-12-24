// A ring of spikes around the center. The ring breathes with the bass and jumps on every beat.
export default {
  name: "Radial",
  author: "loopscope",
  description: "Spectrum wrapped into a circle that pulses with the beat.",
  fade: 0.25,
  settings: {
    spikes: { type: "range", label: "Spikes", min: 32, max: 256, step: 8, default: 128 },
    spin: { type: "range", label: "Spin", min: 0, max: 2, step: 0.05, default: 0.3 },
    fill: { type: "toggle", label: "Filled core", default: true },
  },

  draw(ctx, frame) {
    const { width, height, spectrum, settings, state } = frame;
    state.turn = (state.turn || 0) + frame.dt * settings.spin * (0.4 + frame.mid);
    const cx = width / 2, cy = height / 2, size = Math.min(width, height);
    const r0 = size * (0.16 + frame.bass * 0.06 + frame.beatPulse * 0.03);
    const n = Math.round(settings.spikes);

    if (settings.fill) {
      ctx.fillStyle = frame.color("primary", 0.08 + frame.bass * 0.12);
      ctx.beginPath();
      ctx.arc(cx, cy, r0 * 0.92, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(1.5, (Math.PI * 2 * r0) / n * 0.45);
    for (let i = 0; i < n; i++) {
      // mirror the spectrum so the ring is symmetric: bass at the top and bottom
      const t = i / n, k = Math.floor(Math.abs(t * 2 - 1) * (spectrum.length - 1));
      const v = spectrum[spectrum.length - 1 - k];
      const a = t * Math.PI * 2 + state.turn - Math.PI / 2;
      const len = size * 0.03 + v * size * 0.22;
      ctx.strokeStyle = frame.color(v > 0.8 ? "accent" : "primary", 0.4 + v * 0.6);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
      ctx.stroke();
    }

    // beat ring
    if (frame.beatPulse > 0.02) {
      ctx.strokeStyle = frame.color("accent", frame.beatPulse * 0.8);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r0 + size * 0.3 * (1 - frame.beatPulse), 0, Math.PI * 2);
      ctx.stroke();
    }
  },
};
