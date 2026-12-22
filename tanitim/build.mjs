// out/frames (video zamanına çevrilmiş ekran kareleri) + out/music.wav → out/Fabwina-tanitim.mp4 (60 fps, 1080p)
import fs from 'fs';
import { execFileSync } from 'child_process';
const T = JSON.parse(fs.readFileSync('out/timeline.json', 'utf8'));
// Ekran yayını kareleri sırasız gelebilir: zaman damgasına göre sırala
const order = T.frames.map((t, i) => ({ t, i })).sort((a, b) => a.t - b.t);
const f = order.map((x) => x.t);
const name = (k) => `${T.dir.replace(/\\/g, '/')}/${String(order[k].i).padStart(5, '0')}.jpg`;
// Her kare bir sonrakine kadar ekranda kalır (ekran yayını yalnızca değişince kare gönderir)
const lines = order.map((x, k) => `file '${name(k)}'\nduration ${Math.max(0.001, (f[k + 1] ?? x.t + 1 / 60) - x.t).toFixed(4)}`);
lines.push(`file '${name(order.length - 1)}'`);
fs.writeFileSync('out/frames.txt', lines.join('\n'));
const music = fs.existsSync('out/music.wav') && !process.env.NO_MUSIC;
const OUTF = 'out/Fabwina-tanitim.mp4';
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', 'out/frames.txt', ...(music ? ['-i', 'out/music.wav'] : []),
  '-vf', `fps=${process.env.FPS || 60},scale=1920:1080:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-movflags', '+faststart',
  ...(music ? ['-c:a', 'aac', '-b:a', '192k', '-shortest'] : []), OUTF], { stdio: 'inherit' });
if (music) execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', OUTF, '-c:v', 'copy', '-an', OUTF.replace('.mp4', '-sessiz.mp4')], { stdio: 'inherit' });
console.log('✓', OUTF, `${(f.at(-1) - f[0]).toFixed(1)} sn`);
