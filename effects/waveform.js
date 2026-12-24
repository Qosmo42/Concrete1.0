// An oscilloscope: the raw sound wave as a glowing line, with ghost lines of earlier frames.
export default {
  name: "Waveform",
  author: "loopscope",
  description: "The sound wave itself, like on an oscilloscope.",
  fade: 0.6,
  settings: {
    thickness: { type: "range", label: "Line", min: 1, max: 8, step: 0.5, default: 2.5 },
    zoom: { type: "range", label: "Zoom", min: 0.5, max: 4, step: 0.1, default: 1.5 },
    glow: { type: "toggle", label: "Glow", default: true },
  },

  draw(ctx, frame) {
    const { width, height, waveform, settings } = frame;
    // start at a rising zero crossing so the wave stands still instead of jittering
    let start = 0;
    const span = Math.floor(waveform.length / settings.zoom / 2);
    for (let i = 1; i < waveform.length - span; i++) {
      if (waveform[i - 1] < 0 && waveform[i] >= 0) { start = i; break; }
    }
    // the auto gain keeps quiet songs visible
    let peak = 0.02;
    for (let i = start; i < start + span; i++) peak = Math.max(peak, Math.abs(waveform[i]));
    const amp = (height * 0.38) / peak;

    ctx.lineWidth = settings.thickness * (1 + frame.beatPulse * 0.8);
    ctx.lineJoin = "round";
    ctx.strokeStyle = frame.color(frame.beatPulse > 0.5 ? "accent" : "primary");
    if (settings.glow) {
      ctx.shadowColor = frame.color("accent", 0.6);
      ctx.shadowBlur = 12 + frame.volume * 20;
    }
    ctx.beginPath();
    const step = Math.max(1, Math.floor(span / width));
    for (let i = 0; i < span; i += step) {
      const x = (i / span) * width;
      const y = height / 2 + waveform[start + i] * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  },
};
