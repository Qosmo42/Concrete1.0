import fs from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'public/images');

const ASSETS = [
  [
    'hero-collar.jpg',
    'https://images.pexels.com/photos/30985153/pexels-photo-30985153/free-photo-of-elegant-portrait-of-woman-with-gold-jewelry.jpeg?auto=compress&w=1600',
  ],
  [
    'chapter-eternals.jpg',
    'https://images.pexels.com/photos/2849742/pexels-photo-2849742.jpeg?auto=compress&w=1600',
  ],
  [
    'chapter-nocturne.jpg',
    'https://images.pexels.com/photos/2735981/pexels-photo-2735981.jpeg?auto=compress&w=1600',
  ],
  [
    'chapter-sovereign.jpg',
    'https://images.pexels.com/photos/32988751/pexels-photo-32988751/free-photo-of-elegant-diamond-ring-on-blue-velvet-stand.jpeg?auto=compress&w=1600',
  ],
  [
    'piece-etoile-collier.jpg',
    'https://images.pexels.com/photos/12074236/pexels-photo-12074236.jpeg?auto=compress&w=1600',
  ],
  [
    'piece-halo-studs.jpg',
    'https://images.pexels.com/photos/5370644/pexels-photo-5370644.jpeg?auto=compress&w=1600',
  ],
  [
    'piece-lumiere-sapphire.jpg',
    'https://images.pexels.com/photos/10361481/pexels-photo-10361481.jpeg?auto=compress&w=1600',
  ],
  [
    'piece-celeste-ribbon.jpg',
    'https://images.pexels.com/photos/8306529/pexels-photo-8306529.jpeg?auto=compress&w=1600',
  ],
  [
    'piece-nocturne-set.jpg',
    'https://images.pexels.com/photos/7700270/pexels-photo-7700270.jpeg?auto=compress&w=1600',
  ],
  [
    'piece-sovereign-ruby.jpg',
    'https://images.pexels.com/photos/4974507/pexels-photo-4974507.jpeg?auto=compress&w=1600',
  ],
  [
    'atelier-craft.jpg',
    'https://images.pexels.com/photos/15955334/pexels-photo-15955334/free-photo-of-jeweller-working-on-silver-jewelry.jpeg?auto=compress&w=1600',
  ],
  [
    'manifesto-macro.jpg',
    'https://images.pexels.com/photos/6263069/pexels-photo-6263069.jpeg?auto=compress&w=1600',
  ],
];

await fs.mkdir(OUT_DIR, { recursive: true });

for (const [filename, url] of ASSETS) {
  const dest = path.join(OUT_DIR, filename);
  try {
    await fs.access(dest);
    continue;
  } catch {
    // Missing locally (e.g., fresh remote build); attempt download
  }

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) {
      console.warn(`Skipped ${filename}: HTTP ${res.status}`);
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(dest, buf);
    console.log(`Fetched ${filename} (${Math.round(buf.length / 1024)}KB)`);
  } catch (err) {
    console.warn(`Skipped ${filename}:`, String(err));
  }
}
