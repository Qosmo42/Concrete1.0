// Every beat throws a burst of particles from the center. They drift, slow down and fade.
export default {
  name: "Particles",
  author: "loopscope",
  description: "Bursts of particles on every beat.",
  fade: 0.18,
  settings: {
    amount: { type: "range", label: "Per beat", min: 10, max: 300, step: 10, default: 120 },
    speed: { type: "range", label: "Speed", min: 0.2, max: 3, step: 0.1, default: 1 },
    shape: { type: "select", label: "Shape", options: ["dots", "lines"], default: "dots" },
  },

  setup(ctx, frame) {
    frame.state.particles = [];
  },

  draw(ctx, frame) {
    const { width, height, settings, state } = frame;
    const list = state.particles;
    const size = Math.min(width, height);

    if (frame.beat) {
      const n = Math.round(settings.amount * (0.5 + frame.beatStrength));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = (0.2 + Math.random()) * size * 0.9 * settings.speed;
        list.push({ x: width / 2, y: height / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, accent: Math.random() < 0.15 });
      }
      if (list.length > 4000) list.splice(0, list.length - 4000);
    }

    // a quiet stream between beats, driven by the treble
    if (Math.random() < frame.treble * 0.8) {
      const a = Math.random() * Math.PI * 2, v = size * 0.15 * settings.speed;
      list.push({ x: width / 2, y: height / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.6, accent: false });
    }

    const drag = Math.pow(0.25, frame.dt);
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      const px = p.x, py = p.y;
      p.x += p.vx * frame.dt;
      p.y += p.vy * frame.dt;
      p.vx *= drag;
      p.vy *= drag;
      p.life -= frame.dt * 0.6;
      if (p.life <= 0) { list.splice(i, 1); continue; }

      const color = frame.color(p.accent ? "accent" : "primary", p.life);
      if (settings.shape === "lines") {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(p.x + (p.x - px) * 2, p.y + (p.y - py) * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1 + p.life * 2.5 + frame.bass * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },
};
