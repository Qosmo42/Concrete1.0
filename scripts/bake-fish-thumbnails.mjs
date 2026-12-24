// npm run bake:fish。鱼的 3D 模型、鱼种或摄影参数更新后重新拍摄。不会启动游戏服务或访问玩家存档。
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { launchVenueBrowser } from './lib/playVenue.mjs';

const root = new URL('../', import.meta.url);
const bundle = await build({
  stdin: {
    resolveDir: fileURLToPath(root),
    contents: `
      import { WebGLRenderer } from 'three';
      import { FISHING_CATALOG } from './src/game/fishing/FishCatalog.js';
      import { getFish3DThumbCacheKey, captureFish3DThumb } from './src/ui/FishThumbnails.js';
      window.bakeFish = () => {
        const renderer = new WebGLRenderer();
        const pictures = {};
        try {
          for (const item of FISHING_CATALOG) {
            for (const unlocked of [true, false]) {
              const key = getFish3DThumbCacheKey(item, unlocked);
              const url = captureFish3DThumb(renderer, item, unlocked);
              if (!url?.startsWith('data:image/webp;base64,')) throw new Error('拍摄失败 ' + key);
              pictures[key] = url;
            }
          }
        } finally {
          renderer.dispose();
        }
        return pictures;
      };
    `,
  },
  bundle: true, format: 'iife', write: false,
});
const browser = await launchVenueBrowser();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const pictures = await page.evaluate(() => window.bakeFish());
  assert.deepEqual(errors, []);
  const count = Object.keys(pictures).length;
  assert.ok(count > 0);
  const content = JSON.stringify(pictures, null, 2) + '\n';
  await writeFile(new URL('public/data/fish-studio.json', root), content);
  console.log('已拍摄', count, '张 3D 渔获缩略图，合计', Buffer.byteLength(content), '字节');
} finally {
  await browser.close();
}

