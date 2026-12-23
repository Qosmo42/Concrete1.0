// node render.mjs '{"scene":"clouds","line":"...","top":"...","duration":9,"seed":3}' out.mp4
// Renders an original low-poly cutscene in headless Chromium and encodes it with ffmpeg.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const dir = path.dirname(fileURLToPath(import.meta.url));
const p = JSON.parse(process.argv[2]);
const outFile = process.argv[3];
const FPS = 30, D = p.duration || 9;

const types = {'.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.ttf': 'font/ttf'};
const server = http.createServer((req, res) => {
  const f = path.join(dir, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(dir) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream'});
  fs.createReadStream(f).pipe(res);
}).listen(0);
const port = server.address().port;

const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
const page = await browser.newPage({viewport: {width: 400, height: 300}});
page.on('pageerror', e => { console.error('page error:', e.message); process.exitCode = 1; });
await page.goto(`http://127.0.0.1:${port}/scene.html`);
await page.waitForFunction(() => window.ready);
await page.evaluate(q => window.setup(q), p);

// Video: PS2-ish grain on top of the hard-pixel frames. Audio: a quiet synth pad (original, generated).
const pad = `0.07*sin(2*PI*110*t)+0.05*sin(2*PI*164.8*t)*(0.6+0.4*sin(2*PI*0.13*t))+0.045*sin(2*PI*220*t)+0.035*sin(2*PI*261.6*t)*(0.5+0.5*sin(2*PI*0.21*t))+0.025*sin(2*PI*329.6*t)`;
const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
  '-f', 'lavfi', '-i', `aevalsrc='${pad}':s=44100:d=${D}`,
  '-filter_complex', `[0:v]noise=alls=6:allf=t,format=yuv420p[v];[1:a]lowpass=f=1400,aecho=0.8:0.6:420|780:0.35|0.25,afade=t=in:d=1.2,afade=t=out:st=${D - 1.5}:d=1.5,volume=1.6[a]`,
  '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-c:a', 'aac', '-b:a', '96k',
  '-t', String(D), '-movflags', '+faststart', outFile], {stdio: ['pipe', 'inherit', 'inherit']});

const t0 = Date.now();
for (let i = 0; i < Math.round(D * FPS); i++) {
  const url = await page.evaluate(t => window.frame(t), i / FPS);
  const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
}
ff.stdin.end();
await new Promise((ok, no) => ff.on('close', c => c ? no(new Error('ffmpeg ' + c)) : ok()));
await browser.close();
server.close();
console.error(`cutscene ${outFile}: ${D}s in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
