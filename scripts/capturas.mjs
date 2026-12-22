// Captura pantallas reales de la app (datos sintéticos) con Chrome headless vía CDP.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://localhost:4300';
const out = 'src/landing/img';
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--remote-debugging-port=9333', '--hide-scrollbars',
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'cap-'))}`, 'about:blank']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(2500);
const [page] = (await (await fetch('http://127.0.0.1:9333/json')).json()).filter((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m.result); };
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });

// Sesión de demostración (token sin firmar de la propia app, solo en local).
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = `${b64({ alg: 'none' })}.${b64({ username: 'admin', role: 'admin', exp: Math.floor(Date.now() / 1000) + 3600 })}.demo`;
await send('Page.enable');
await send('Page.navigate', { url: `${base}/login` });
await sleep(2500);
await send('Runtime.evaluate', { expression: `localStorage.setItem('incidencias360_demo_token','${token}')` });

for (const [name, path, width, height] of [['panel', '/dashboard', 1280, 800], ['lista', '/incidencias', 1280, 800], ['movil', '/incidencias', 390, 780]]) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await send('Page.navigate', { url: base + path });
  await sleep(4000);
  const { data } = await send('Page.captureScreenshot', { format: 'webp', quality: 82 });
  writeFileSync(`${out}/${name}.webp`, Buffer.from(data, 'base64'));
  console.log('ok', name);
}
ws.close(); chrome.kill();
