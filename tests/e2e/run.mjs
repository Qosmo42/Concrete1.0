/** End-to-end checks in real Chrome against the production build. Run `npm run build` first. */
import { fastForward, open } from './harness.mjs';

const h = await open();
const { page } = h;
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`); };
const g = (f, ...a) => page.evaluate(f, ...a);
const state = () => g(() => blackout.game.state);
const until = (s) => page.waitForFunction((x) => blackout.game.state === x, { timeout: 15000 }, s);
const loop = (on) => g((run) => { const { renderer, game } = blackout; renderer.setAnimationLoop(run ? (t) => game.tick(t) : null); }, on);
const settled = (id) => page.waitForFunction((i) => getComputedStyle(document.getElementById(i)).opacity === '1', {}, id);

try {
  await h.ready();
  await settled('title');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('loading')).opacity === '0');
  await h.shot('title');
  check('title screen appears after loading', (await state()) === 'title');
  check('audio stays off until a gesture', (await g(() => blackout.game.audio.state)) === 'none');

  // --- real input, real time ---
  await page.click('#start');
  await until('playing');
  check('audio runs after the first click', (await g(() => blackout.game.audio.state)) === 'running');
  check('pointer is locked', await g(() => blackout.game.input.locked));
  const a0 = await g(() => ({ ...blackout.game.sim.aim }));
  await page.mouse.move(900, 420, { steps: 8 });
  await page.waitForFunction((y) => Math.abs(blackout.game.sim.aim.yaw - y) > 0.02, { timeout: 4000 }, a0.yaw);
  check('mouse turns the gun', true);
  await page.mouse.down();
  await page.waitForFunction(() => blackout.game.sim.score.shots >= 10, { timeout: 5000 });
  const heat = await g(() => blackout.game.sim.weapon.heat);
  await page.mouse.up();
  check('holding the left button fires and builds heat', heat > 0.1, heat.toFixed(2));
  await page.waitForFunction((x) => blackout.game.sim.weapon.heat < x * 0.5, { timeout: 5000 }, heat);
  check('weapon cools by itself', true);
  const k0 = await g(() => ({ y: blackout.game.sim.aim.yaw, s: blackout.game.sim.score.shots }));
  await page.keyboard.down('ArrowLeft'); await page.keyboard.down('Space');
  await page.waitForFunction((k) => blackout.game.sim.aim.yaw < k.y - 0.05 && blackout.game.sim.score.shots > k.s, { timeout: 5000 }, k0);
  await page.keyboard.up('ArrowLeft'); await page.keyboard.up('Space');
  check('keyboard aims and fires', true);

  // --- pause ---
  await page.keyboard.press('KeyP');
  await settled('pause');
  const t1 = await g(() => blackout.game.sim.time);
  await g(() => new Promise((r) => { let n = 0; const f = () => (++n > 20 ? r() : requestAnimationFrame(f)); f(); }));
  check('pause freezes the mission and frees the cursor', (await state()) === 'paused' && (await g(() => blackout.game.sim.time)) === t1 && !(await g(() => blackout.game.input.locked)));
  await h.shot('pause');
  await page.click('#pause-settings'); await settled('settings'); await h.shot('settings');
  await g(() => { const e = document.getElementById('sens'); e.value = '1.5'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  check('settings persist', (await g(() => JSON.parse(localStorage.getItem('blackout.v1')).sensitivity)) === 1.5);
  await page.click('#settings-back'); await settled('pause');
  await page.click('#resume');
  await page.waitForFunction((t) => blackout.game.state === 'playing' && blackout.game.sim.time > t, {}, t1);
  check('resume continues the same mission', true);
  await g(() => document.exitPointerLock());
  await until('paused');
  check('losing pointer lock pauses', true);
  await settled('pause');
  await page.click('#restart');
  await until('playing');
  const r = await g(() => { const s = blackout.game.sim; return [s.score.shots, s.integrity, s.weapon.heat, s.time]; });
  check('restart resets the mission', r[0] === 0 && r[1] === 100 && r[2] === 0 && r[3] < 1, r.map((x) => +x.toFixed(2)).join(', '));

  await page.keyboard.press('KeyP'); await until('paused');
  await g(() => { const G = blackout.game; G.resume(); return new Promise((r) => setTimeout(r)); });
  await page.waitForFunction(() => blackout.game.input.locked && blackout.game.state !== 'paused', { timeout: 5000 });
  await g(() => { const G = blackout.game; G.pause(); G.resume(); });
  await g(() => new Promise((r) => { let n = 0; const f = () => (++n > 20 ? r() : requestAnimationFrame(f)); f(); }));
  check('instant restart after release is not mistaken for lost focus', (await state()) !== 'paused', await state());

  // --- overheat, then victory (fast-forward with the bot) ---
  await loop(false);
  await g(() => { const G = blackout.game; G.input.mouseFire = true; for (let i = 0; i < 420 && !G.sim.weapon.overheated; i++) G.advance(1 / 60); });
  await fastForward(page, 0.3);
  check('sustained fire overheats and locks the gun', await g(() => blackout.game.sim.weapon.overheated && document.getElementById('thermal').classList.contains('on')));
  await h.shot('overheat');
  await g(() => { blackout.game.input.mouseFire = false; });
  await fastForward(page, 3);
  check('overheated gun recovers', !(await g(() => blackout.game.sim.weapon.overheated)));
  await fastForward(page, 30, true); await h.shot('combat-1');
  await g(() => { blackout.game.sim.integrity = Math.max(blackout.game.sim.integrity, 90); });
  await fastForward(page, 22, true); await h.shot('combat-2');
  await g(() => { blackout.game.sim.integrity = 100; });
  await fastForward(page, 45, true);
  check('surviving 90 seconds wins', (await state()) === 'results' && (await g(() => blackout.game.sim.phase)) === 'victory');
  await settled('results'); await h.shot('victory');
  const v = await g(() => ({ score: blackout.game.sim.score.score, shown: document.getElementById('r-score').textContent, kills: { ...blackout.game.sim.score.kills }, best: blackout.game.settings.best }));
  check('results match the simulation', v.shown === v.score.toLocaleString('en') && v.best === v.score, JSON.stringify(v.kills));

  // --- defeat ---
  await page.click('#again');
  check('replay starts a fresh mission', (await state()) === 'intro' && (await g(() => blackout.game.sim.score.score)) === 0);
  await fastForward(page, 34); await h.shot('under-attack');
  await g(() => { const G = blackout.game; for (let i = 0; i < 6000 && G.state === 'playing'; i++) G.advance(1 / 60); });
  await fastForward(page, 2.6); await h.shot('defeat-outro');
  await fastForward(page, 12);
  check('losing all integrity ends in defeat', (await g(() => blackout.game.sim.phase)) === 'defeat' && (await state()) === 'results');
  await settled('results'); await h.shot('defeat');

  // --- resource stability across many restarts ---
  const mem = () => g(() => ({ ...blackout.renderer.info.memory, programs: blackout.renderer.info.programs.length }));
  const m0 = await mem();
  for (let i = 0; i < 5; i++) { await page.keyboard.press('KeyR'); await fastForward(page, 6, true); await g(() => blackout.game.pause()); }
  const m1 = await mem();
  check('restarts leak no GPU resources or shader variants', JSON.stringify(m0) === JSON.stringify(m1), JSON.stringify(m1));

  await loop(true);
  await page.setViewport({ width: 1024, height: 640 });
  await page.waitForFunction(() => Math.abs(blackout.renderer.domElement.width / blackout.renderer.domElement.height - 1.6) < 0.01);
  await page.evaluate(() => document.getElementById('quit').click());
  await until('title'); await settled('title'); await h.shot('title-small');
  check('resize keeps the aspect ratio and quit returns to title', true);
} catch (e) { check('suite completed', false, e.message); await h.shot('failure'); }
check('no console errors or warnings', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
check('no external network requests', h.external.length === 0, h.external.join(' '));
await h.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
