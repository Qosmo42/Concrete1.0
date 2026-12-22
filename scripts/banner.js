import fs from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import '../src/card.js';

const W = 1280, H = 640, GOLD = '#F7C948';
const c = createCanvas(W, H), x = c.getContext('2d');

x.fillStyle = '#060606'; x.fillRect(0, 0, W, H);
let s = 11; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
x.fillStyle = 'rgba(255,255,255,0.05)';
for (let i = 0; i < 14000; i++) x.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * H), 1, 1);

const logo = await loadImage(fs.readFileSync('assets/brand/logo.png'));
x.fillStyle = GOLD; x.fillRect(86, 96, 150, 150);
x.drawImage(logo, 76, 86, 150, 150);

x.textBaseline = 'alphabetic';
x.font = '400 170px "UW Display"';
x.fillStyle = '#f4f1e8';
x.fillText('UNIQUE', 70, 410);
x.fillStyle = GOLD;
x.fillText('WELCOME', 70, 575);

x.font = '700 20px "UW Mono"';
try { x.letterSpacing = '3px'; } catch {}
x.fillStyle = '#8f8c82';
x.fillText('DISCORD WELCOME CARDS', 262, 172);
x.fillText('OPEN SOURCE  //  ANIMATED', 262, 210);
try { x.letterSpacing = '0px'; } catch {}

const card = await loadImage(fs.readFileSync('assets/preview-gold.png'));
x.save(); x.translate(1030, 380); x.rotate(-0.06);
x.drawImage(card, -230, -90, 460, 180);
x.restore();

fs.writeFileSync('assets/brand/banner.png', c.toBuffer('image/png'));
console.log('banner ok');
