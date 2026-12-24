import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

// 真实浏览器、内存页。检测首次按键是否重复创建设备，以及远离舞台后是否还在排音符。
export async function checkAudioStartup() {
  const executablePath = [
    process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', chromium.executablePath(),
  ].find(p => p && existsSync(p));
  assert.ok(executablePath, '需要 Chrome 或 CHROME_PATH');
  const bundle = await build({
    stdin: {
      contents: `
        import { createSoundEngine } from './src/engine/SoundEngine.js';
        import { createBarClubMusicEngine } from './src/game/BarClubMusicEngine.js';
        window.engines = { createSoundEngine, createBarClubMusicEngine };
      `,
      resolveDir: fileURLToPath(new URL('../../', import.meta.url)),
    },
    bundle: true, format: 'iife', platform: 'browser', write: false,
  });
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    for (const mode of ['desktop', 'blocked', 'touch', 'standalone']) {
      const page = await browser.newPage({ hasTouch: mode === 'touch' });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      // 让存档偏好有正常的同源存储，不访问网络或用户目录。
      await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<button>音频手势测试</button>' }));
      await page.goto('http://127.0.0.1/audio-check');
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      const initial = await page.evaluate(mode => {
        const contexts = [], timers = new Set();
        const nativeSet = window.setInterval, nativeClear = window.clearInterval;
        window.setInterval = (fn, delay, ...args) => {
          const handle = nativeSet(fn, delay, ...args);
          if (delay === 25) timers.add(handle);
          return handle;
        };
        window.clearInterval = handle => {
          timers.delete(handle);
          nativeClear(handle);
        };
        let refuseOnce = mode === 'blocked';
        window.AudioContext = class extends AudioContext {
          constructor(...args) {
            if (refuseOnce) {
              refuseOnce = false;
              throw new Error('gesture required');
            }
            super(...args);
            contexts.push(this);
          }
        };
        const sound = mode === 'standalone' ? null : engines.createSoundEngine({ startLocked: true });
        sound?.prepareOutput();
        const club = engines.createBarClubMusicEngine({ getPlaybackContext: sound?.getPlaybackContext });
        club.updateSpatial({ x: 0, z: 0 });
        const read = () => [contexts.length, !!sound?.getPlaybackContext(), timers.size];
        window.qa = { sound, club, contexts, timers, read };
        return read();
      }, mode);
      assert.deepEqual(initial, [Number(mode === 'desktop' || mode === 'touch'), false, 0]);
      if (mode !== 'standalone') {
        await page.keyboard.press('KeyA');
        assert.deepEqual(await page.evaluate(() => qa.read()), initial);
        await page.evaluate(() => qa.sound.setLoadingLocked(false));
      }
      if (mode === 'touch') await page.touchscreen.tap(20, 20);
      else await page.keyboard.press('KeyW');
      await page.waitForFunction(() => qa.contexts[0]?.state === 'running' && qa.club.getBeatState().unlocked);
      const playback = await page.evaluate(async () => {
        const { club, sound, contexts, timers } = qa;
        const counts = [timers.size];
        for (const change of [
          () => club.updateSpatial({ x: 572, z: -1540 }),
          () => club.setMuted(true),
          () => club.setMuted(false),
          () => club.updateSpatial({ x: 0, z: 0 }),
          () => club.setForceFullGain(true),
          () => club.setForceFullGain(false),
        ]) {
          change();
          counts.push(timers.size);
        }
        club.dispose();
        // 通过状态变化检查实际音频设备归属，允许浏览器异步关闭设备。
        const waitForClose = async () => {
          const end = performance.now() + 1500;
          while (contexts[0].state !== 'closed' && performance.now() < end) {
            await new Promise(r => setTimeout(r, 20));
          }
        };
        if (!sound) await waitForClose();
        const afterClub = contexts[0].state;
        sound?.destroy();
        await waitForClose();
        return { counts, afterClub, last: contexts[0].state, timers: timers.size, devices: contexts.length };
      });
      assert.deepEqual(playback, {
        counts: [0, 1, 0, 1, 0, 1, 0],
        afterClub: mode === 'standalone' ? 'closed' : 'running',
        last: 'closed', timers: 0, devices: 1,
      });
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
