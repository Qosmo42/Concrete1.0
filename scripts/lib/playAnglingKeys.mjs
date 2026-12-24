import { reelInput } from './playFishing.mjs';

export async function fishByKeyboard(page, { start='f', onPhase } = {}) {
  const down = new Set();
  async function change(k, yes) {
    if (down.has(k) === !!yes) return;
    if (yes) {
      await page.keyboard.down(k);
      down.add(k);
    } else {
      await page.keyboard.up(k);
      down.delete(k);
    }
  }
  const seen = new Set();
  const t0 = Date.now();
  try {
    if (start) await page.keyboard.press(start, { delay: 80 });
    while (Date.now() - t0 < 70_000) {
      const data = await page.evaluate(() => {
        const m = window.__MAP_STUDIO__, f = m.fishing.getState();
        return { phase: f.phase, fight: f.fight, bite: f.biteAlert, tutorial: m.firstPlayTutorial.isOpen(), error: f.failure };
      });
      if (data.tutorial || ['missed', 'retry', 'caught', 'idle'].includes(data.phase)) return data;
      const s = data.fight;
      const mask = data.bite ? 1 : data.phase === 'reeling' ? reelInput(s) : 0;
      await change('Space', mask & 1);
      await change('KeyA', mask & 2);
      await change('KeyD', mask & 4);
      const snap = data.phase === 'reeling' ? s.state : data.phase;
      if (!seen.has(snap)) {
        seen.add(snap);
        await onPhase?.(snap);
      }
      await page.waitForTimeout(65);
    }
    throw new Error('控竿超时');
  } finally {
    for (const k of down) await page.keyboard.up(k);
  }
}

