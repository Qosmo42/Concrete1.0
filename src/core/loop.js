import { PHYSICS } from "../game/config.js";

// Fixed-step accumulator. Physics always advances in steps of `step` seconds,
// whatever the render frame rate, so the game plays the same at 30 and 144 fps.
export function createFixedStep({ step = PHYSICS.STEP, maxAccum = PHYSICS.MAX_ACCUM, update }) {
  let acc = 0;
  let steps = 0;
  return {
    get steps() {
      return steps;
    },
    // Feed one rendered frame. Returns the interpolation factor (0..1) for rendering.
    advance(frameDt) {
      acc += Math.max(0, frameDt);
      if (acc > maxAccum) acc = maxAccum;
      while (acc >= step) {
        update(step);
        acc -= step;
        steps++;
      }
      return acc / step;
    },
    reset() {
      acc = 0;
    },
  };
}

// Browser driver: one render per animation frame, physics through the accumulator.
export function startLoop({ fixed, render, isPaused = () => false }) {
  let last = performance.now();
  let raf = 0;
  const frame = (now) => {
    const dt = (now - last) / 1000;
    last = now;
    const alpha = isPaused() ? 1 : fixed.advance(dt);
    render(isPaused() ? 0 : Math.min(dt, PHYSICS.MAX_ACCUM), alpha);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}
