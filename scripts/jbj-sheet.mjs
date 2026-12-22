// Compose a labelled contact sheet of the JBJ candidate images
import sharp from 'sharp';
import fs from 'node:fs';

const dir = 'C:/Program Files/KMSpico/temp/opencode/jbj';
const out = 'C:/Program Files/KMSpico/temp/opencode/jbj-sheet.png';
const files = [1, 2, 3, 4, 5, 6].map((n) => `${dir}/jbj-official-${n}.png`);

const CELL_W = 500;
const CELL_H = 400;
const COLS = 3;
const ROWS = 2;

const composites = [];
for (let i = 0; i < files.length; i++) {
  const x = (i % COLS) * CELL_W;
  const y = Math.floor(i / COLS) * CELL_H;
  const thumb = await sharp(files[i])
    .resize(CELL_W - 20, CELL_H - 40, { fit: 'contain', background: '#ffffff' })
    .png()
    .toBuffer();
  composites.push({ input: thumb, left: x + 10, top: y + 30 });
  const label = Buffer.from(
    `<svg width="${CELL_W}" height="30"><rect width="${CELL_W}" height="30" fill="#d33"/><text x="10" y="22" font-size="20" font-family="Arial" fill="#fff">CANDIDATE ${i + 1}</text></svg>`
  );
  composites.push({ input: label, left: x, top: y });
}

await sharp({
  create: { width: CELL_W * COLS, height: CELL_H * ROWS, channels: 3, background: '#eeeeee' },
})
  .composite(composites)
  .png()
  .toFile(out);

console.log('sheet written:', out, fs.statSync(out).size, 'bytes');
