// Effect template. Copy this file (or run `npm run new-effect my-effect`), rename it and start drawing.
// Files starting with "_" are not loaded, so this template never shows up in the app.
//
// The app calls draw() about 60 times a second. `ctx` is a normal Canvas 2D context
// (https://developer.mozilla.org/docs/Web/API/CanvasRenderingContext2D). Sizes are in CSS pixels.
//
// Everything in `frame` (all levels are numbers from 0 to 1):
//   frame.width, frame.height   size of the canvas
//   frame.time, frame.dt        seconds since start, seconds since the last frame
//   frame.spectrum              64 numbers, from bass (index 0) to treble (index 63)
//   frame.waveform              the raw sound wave, numbers from -1 to 1
//   frame.bass, frame.mid, frame.treble, frame.volume
//   frame.beat                  true in the one frame a beat hits
//   frame.beatPulse             1 on a beat, then fades back to 0 (nice for flashes)
//   frame.bpm                   estimated tempo, 0 while unknown
//   frame.colors                { background, primary, secondary, accent } of the chosen theme
//   frame.color(name, alpha)    the same colors as "rgba(...)" strings, e.g. frame.color("accent", 0.5)
//   frame.settings              current values of the settings below
//   frame.state                 an empty object that is kept between frames: store your own things here

export default {
  name: "My effect",
  author: "your-github-name",
  description: "One sentence about what it shows.",

  // 0 = draw on a clean canvas every frame. Up to 0.99 = keep a trail of earlier frames.
  fade: 0,

  // Each setting appears in the app's panel. Types: range, toggle, color, select.
  settings: {
    size: { type: "range", label: "Size", min: 0.2, max: 2, step: 0.1, default: 1 },
  },

  // Optional: runs once when the effect starts and whenever the window size changes.
  setup(ctx, frame) {
    frame.state.angle = 0;
  },

  draw(ctx, frame) {
    const { width, height, bass, beatPulse, settings, state } = frame;
    state.angle += frame.dt * (0.5 + frame.mid * 2);

    const radius = Math.min(width, height) * (0.1 + bass * 0.25) * settings.size;
    ctx.fillStyle = frame.color("primary");
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
    ctx.fill();

    // a ring that flashes on every beat
    ctx.strokeStyle = frame.color("accent", beatPulse);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, radius * 1.4, state.angle, state.angle + Math.PI * 1.5);
    ctx.stroke();
  },
};
