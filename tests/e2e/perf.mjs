/** Plays a full mission in real time and reports frame pacing. Run with nothing else busy. */
import { loadavg } from 'node:os';
import { open } from './harness.mjs';

const dpr = Number(process.env.DPR ?? 2);
const h = await open({ dpr, headless: !process.env.HEADED });
await h.ready();
/** Frame pacing of a blank page: whatever this misses is the machine, not the game. */
const noiseFloor = () => h.page.evaluate(() => new Promise((done) => {
  const { renderer, game } = window.blackout; renderer.setAnimationLoop(null);
  let last = 0, n = 0, missed = 0; const f = (t) => { if (n > 5 && t - last > 25) missed++; last = t; if (++n < 300) requestAnimationFrame(f); else { game.last = performance.now(); renderer.setAnimationLoop((x) => game.tick(x)); done(`${(missed / 2.94).toFixed(1)}% missed`); } };
  requestAnimationFrame(f);
}));
const before = await noiseFloor();
await h.page.click('#start');
const result = await h.page.evaluate(() => new Promise((done) => {
  const { game: g, renderer } = window.blackout;
  const frames = [], cpu = [], worst = [], timeline = {};
  const advance = g.advance.bind(g);
  g.advance = (dt) => {
    const s = g.sim;
    if (s && g.state === 'playing') {
      s.integrity = Math.max(s.integrity, 55); // keep the mission alive to its busiest moments
      const t = [...s.projectiles.missiles.filter((m) => m.age > 1), ...s.drones.drones.filter((d) => d.pos.length() < 420)].sort((a, b) => a.pos.length() - b.pos.length())[0];
      g.input.mouseFire = !!t && s.weapon.heat < 0.9 && !s.weapon.overheated;
      if (t) { s.aim.yaw += (Math.atan2(t.pos.x, -t.pos.z) - s.aim.yaw) * 0.15; s.aim.pitch += (Math.atan2(t.pos.y - 76, Math.hypot(t.pos.x, t.pos.z)) - s.aim.pitch) * 0.15; }
    }
    const a = performance.now(); advance(dt); cpu.push(performance.now() - a);
  };
  renderer.info.autoReset = false;
  let last = 0, calls = 0, tris = 0;
  const f = (t) => {
    if (last) { const d = t - last; frames.push(d); if (d > 25) worst.push({ ms: Math.round(d), at: `${g.state} ${(g.sim?.time ?? 0).toFixed(1)}s`, cpu: Math.round(cpu.at(-1) ?? 0) });
      const k = g.state === 'playing' ? `${Math.floor(g.sim.time / 10) * 10}s` : g.state, b = (timeline[k] ??= { n: 0, missed: 0, cpuMax: 0, scale: 0 });
      b.n++; if (d > 25) b.missed++; b.cpuMax = Math.max(b.cpuMax, Math.round(cpu.at(-1) ?? 0)); b.scale = `${g.stage.pipeline.scale} msaa${g.stage.pipeline.samples}`; }
    last = t;
    calls = Math.max(calls, renderer.info.render.calls); tris = Math.max(tris, renderer.info.render.triangles); renderer.info.reset();
    if (g.state === 'paused') return done({ error: 'mission was paused: the window lost focus' });
    if (g.state === 'results') {
      const q = (arr, p) => +[...arr].sort((a, b) => a - b)[Math.floor(arr.length * p)].toFixed(2);
      done({ frames: frames.length, avgFps: +(1000 * frames.length / frames.reduce((a, b) => a + b, 0)).toFixed(1), p50: q(frames, 0.5), p95: q(frames, 0.95), p99: q(frames, 0.99), over25ms: worst.length, longest: worst.sort((a, b) => b.ms - a.ms).slice(0, 6).map((w) => `${w.ms}ms at ${w.at} (cpu ${w.cpu}ms)`), timeline: Object.entries(timeline).map(([k, b]) => `${k}: ${(100 * b.missed / b.n).toFixed(1)}% missed, cpu max ${b.cpuMax}ms, scale ${b.scale}`),
        cpuP50: q(cpu, 0.5), cpuP99: q(cpu, 0.99), peakCalls: calls, peakTriangles: tris, renderScale: g.stage.pipeline.scale, canvas: [renderer.domElement.width, renderer.domElement.height], phase: g.sim.phase });
    } else requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}));
console.log(JSON.stringify({ machineLoad: loadavg().map((x) => +x.toFixed(1)), idleBefore: before, ...result, idleAfter: await noiseFloor() }, null, 1));
console.log(h.errors.slice(0, 4).join('\n') || 'no console errors');
await h.close();
