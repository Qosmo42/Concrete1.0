// Bake ambient occlusion offline: node tools/bakeao.mjs [url]  -> data/ao.bin + data/ao.json
import { chromium } from 'playwright';
import fs from 'fs';
const url = (process.argv[2] || 'http://localhost:8765/') + '?bakeao';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 800, height: 500 } });
p.on('console', m => { if (/ao /.test(m.text())) console.log(m.text()); });
await p.goto(url);
const r = await p.waitForFunction(() => window.__aoBake, null, { timeout: 600000, polling: 1000 }).then(h => h.jsonValue());
fs.writeFileSync(new URL('../data/ao.bin', import.meta.url), Buffer.from(r.b64, 'base64'));
fs.writeFileSync(new URL('../data/ao.json', import.meta.url), JSON.stringify({ sig: r.sig, baked: new Date().toISOString() }));
console.log('baked', Buffer.from(r.b64, 'base64').length, 'values in', r.ms, 'ms');
await b.close();
