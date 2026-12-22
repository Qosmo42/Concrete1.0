// Run a real match in Node with the stub visuals and no browser.
import { Scene } from "three";
import * as visual from "../../src/visual-stub/index.js";
import { createInput } from "../../src/core/input.js";
import { createMatch } from "../../src/game/match.js";
import { levelById } from "../../src/levels/index.js";

export async function headlessMatch(levelId, { seed = 7 } = {}) {
  const view = { scene: new Scene(), render() {} };
  const input = createInput(null);
  const toasts = [];
  const hud = new Proxy({ toast: (t) => toasts.push(t) }, { get: (o, k) => o[k] || (() => {}) });
  const level = levelById(levelId);
  const match = await createMatch({ visual, view, level, input, hud, seed });
  return { match, input, ctx: match.ctx, level, toasts };
}

// Steer the human toward a world direction (converted to screen space through the camera).
export function steer(ctx, wx, wz, sprint = false) {
  const m = Math.hypot(wx, wz);
  if (m < 1e-6) return ctx.input.setVirtual({ x: 0, y: 0, sprint: false });
  const b = ctx.rig.basis();
  const dx = wx / m;
  const dz = wz / m;
  ctx.input.setVirtual({ x: dx * b.rx + dz * b.rz, y: dx * b.fx + dz * b.fz, sprint });
}

// Run the fixed-step physics with a given render frame time.
export function run(match, seconds, frameDt, each) {
  const frames = Math.round(seconds / frameDt);
  for (let i = 0; i < frames && !match.ended; i++) {
    if (each) each();
    match.fixed.advance(frameDt);
  }
}
