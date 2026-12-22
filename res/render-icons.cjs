// Optional asset build. The Windows build uses the checked-in ICO files.
const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const sizes = [16, 20, 24, 28, 32, 36, 40, 48, 60, 64, 72, 80, 96, 128, 256];

async function writeIcon(source, name) {
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  const parts = [header];
  let offset = header.length;
  for (const [i, size] of sizes.entries()) {
    const png = await sharp(source).resize(size, size).ensureAlpha().png().toBuffer();
    const pos = 6 + i * 16;
    header[pos] = header[pos + 1] = size % 256;
    header.writeUInt16LE(1, pos + 4);
    header.writeUInt16LE(32, pos + 6);
    header.writeUInt32LE(png.length, pos + 8);
    header.writeUInt32LE(offset, pos + 12);
    parts.push(png);
    offset += png.length;
  }
  await fs.writeFile(path.join(__dirname, name), Buffer.concat(parts));
}

async function main() {
  const art = await fs.readFile(path.join(__dirname, 'glancebar-icon.svg'));
  const mono = await fs.readFile(path.join(__dirname, 'glancebar-mono.svg'), 'utf8');
  await writeIcon(art, 'glance.ico');
  for (const [color, name] of [['#ffffff', 'tray-white.ico'], ['#101522', 'tray-dark.ico']]) {
    await writeIcon(Buffer.from(mono.replaceAll('currentColor', color)), name);
  }
  const docs = path.join(__dirname, '..', 'docs', 'glancebar');
  await fs.mkdir(docs, {recursive:true});
  await sharp(art).resize(128).png().toFile(path.join(docs, 'icon.png'));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
