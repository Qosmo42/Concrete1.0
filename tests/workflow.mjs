// Exercise the offline maker and open a real downloaded kit without an HTTP server.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, webkit } from 'playwright';

const folder = await mkdtemp(path.join(tmpdir(), 'pixel-folk-'));
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch(
  process.env.CHROME && engine === chromium ? { executablePath: process.env.CHROME } : {}
);
const errors = [];
const observe = (page) => page.on('pageerror', (e) => errors.push(e.message));

// The maker writes uncompressed entries with known lengths. Only extract the two demo files.
function entries(data) {
  const files = new Map();
  let offset = 0;
  while (data.readUInt32LE(offset) === 0x04034b50) {
    assert.equal(data.readUInt16LE(offset + 8), 0);
    const size = data.readUInt32LE(offset + 18),
      nameLength = data.readUInt16LE(offset + 26);
    const start = offset + 30 + nameLength + data.readUInt16LE(offset + 28);
    files.set(data.toString('utf8', offset + 30, offset + 30 + nameLength), data.subarray(start, start + size));
    offset = start + size;
  }
  assert.equal(data.readUInt32LE(offset), 0x02014b50);
  assert.equal(data.readUInt32LE(data.length - 22), 0x06054b50);
  return files;
}
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  observe(page);
  page.setDefaultTimeout(10000);
  await page.goto(new URL('../index.html', import.meta.url).href);
  const click = (id) => page.locator(id).click();
  const frame = () => page.inputValue('#seek');
  await page.waitForSelector('#poses button');
  await click('#poses button[data-i="1"]');
  await click('#next');
  assert.equal(await frame(), '1');
  await click('#prev');
  await click('#prev');
  assert.equal(await frame(), '7');
  await click('#flip');
  await click('#expand');
  await page.waitForSelector('#enlarge[open] #big');
  await page.keyboard.press('Escape');
  await page.waitForSelector('main #big');
  await click('#backdrop');
  await click('#test');
  await page.waitForFunction(() => document.querySelector('#play').width !== 300);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.press('Space');
  await page.waitForTimeout(250);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('x');
  await click('#game .close');

  await page.fill('#name', 'Snow, "Kit"');
  await click('#undo');
  assert.equal(await page.inputValue('#name'), 'Santa');
  await click('#redo');
  assert.equal(await page.inputValue('#name'), 'Snow, "Kit"');
  await click('#tab-Clothes');
  await page.locator('input[type=color][data-k=topColor]').evaluate((el) => {
    el.value = '#123456';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click('#export');
  const recipe = JSON.parse(await page.inputValue('#recipe'));
  assert.equal(recipe.name, 'Snow, "Kit"');
  assert.equal(recipe.topColor, '#123456');
  const download = async (selector) => {
    const [file] = await Promise.all([page.waitForEvent('download'), click(selector)]);
    return readFile(await file.path());
  };
  const png = await download('#frame');
  assert.equal(png.readUInt32BE(16), 96);
  assert.equal(png.readUInt32BE(20), 96);
  const files = entries(await download('#zip'));
  const atlas = JSON.parse(files.get('character.json'));
  assert.deepEqual(atlas.meta.character, recipe);
  assert.deepEqual(JSON.parse(files.get('recipe.json')), recipe);
  assert.equal(files.get('character.png').readUInt32BE(16), atlas.meta.size.w);
  assert.equal(files.get('character.png').readUInt32BE(20), atlas.meta.size.h);
  assert.deepEqual(await download('#png'), files.get('character.png'));
  for (const name of ['demo.html', 'pixelfolk.js']) await writeFile(path.join(folder, name), files.get(name));
  const demo = await browser.newPage();
  observe(demo);
  await demo.goto(pathToFileURL(path.join(folder, 'demo.html')).href);
  await demo.waitForFunction(
    () =>
      typeof PixelFolk === 'object' &&
      document.querySelector('#c').getContext('2d').getImageData(0, 0, 1, 1).data[3] === 255,
    null,
    { timeout: 5000 }
  );
  await demo.keyboard.press('x');
  await demo.waitForTimeout(350);
  await writeFile(path.join(folder, 'example.html'), await page.textContent('#code'));
  await demo.goto(pathToFileURL(path.join(folder, 'example.html')).href);
  await demo.waitForFunction(
    () => {
      const canvas = document.querySelector('canvas');
      return canvas
        .getContext('2d')
        .getImageData(0, 0, canvas.width, canvas.height)
        .data.some((v, i) => i % 4 === 3 && v);
    },
    null,
    { timeout: 5000 }
  );
  await demo.close();
  await page.fill('#recipe', '{');
  await click('#apply');
  assert.match(await page.textContent('#note'), /complete/);
  await page.fill('#recipe', JSON.stringify({ kin: 'bird', name: 'Pip', wings: 'skin' }));
  await click('#apply');
  await page.waitForSelector('#poses button:has-text("Hang")');
  assert.equal(await page.inputValue('#name'), 'Pip');
  await click('#undo');
  assert.equal(await page.inputValue('#name'), 'Snow, "Kit"');
  for (const width of [1440, 1024, 820, 768, 430, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
  assert.deepEqual(errors, []);
  console.log(
    engine.name() + ': playback, playtest, history, custom colours, recipes, PNGs, offline ZIP and demo passed'
  );
} finally {
  await browser.close();
  await rm(folder, { recursive: true, force: true });
}
