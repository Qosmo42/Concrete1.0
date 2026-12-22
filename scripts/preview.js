import fs from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { renderCard, renderAnimatedCard, THEMES } from '../src/card.js';

function fakeAvatar() {
  const c = createCanvas(256, 256);
  const x = c.getContext('2d');
  x.fillStyle = '#d9d2c3'; x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#1b1b1d';
  x.beginPath(); x.arc(128, 98, 48, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.ellipse(128, 240, 88, 74, 0, 0, Math.PI * 2); x.fill();
  return c.toBuffer('image/png');
}

fs.mkdirSync('assets', { recursive: true });
const avatar = fakeAvatar();
const base = { username: 'Arshia', avatar, guildName: 'Unique RP', memberCount: 1337, dateLabel: '20 DEC 2026' };

for (const theme of Object.keys(THEMES)) fs.writeFileSync(`assets/preview-${theme}.png`, await renderCard({ ...base, theme }));
fs.writeFileSync('assets/preview-gold.gif', await renderAnimatedCard({ ...base, theme: 'gold' }));
fs.writeFileSync('assets/preview-goodbye.png', await renderCard({ ...base, kind: 'goodbye', memberCount: 1336, theme: 'ember' }));
console.log('Previews written to ./assets');
