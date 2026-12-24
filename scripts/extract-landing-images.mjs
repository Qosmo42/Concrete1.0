// Extracts the base64 images embedded in hb-tech-landing.html into public/images/landing as WebP.
// Images that already exist (e.g. replaced with new photos) are skipped.
// Usage: node scripts/extract-landing-images.mjs <path-to-hb-tech-landing.html>
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

// Order matches the order the images appear in the HTML file.
const NAMES = [
  'mon-an',
  'nha-hang',
  'quan-nhau',
  'quan-ca-phe',
  'dien-nuoc',
  'ban-le',
  'theo-yeu-cau',
  'tom-nuong',
  'muc-hap',
  'ca-chien',
  'goi-hai-san',
  'oc-huong',
  'bia-sai-gon',
]

const htmlPath = process.argv[2]
if (!htmlPath) {
  console.error('Usage: node scripts/extract-landing-images.mjs <path-to-html>')
  process.exit(1)
}

const html = readFileSync(htmlPath, 'utf8')
const matches = [...html.matchAll(/data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)/g)]

if (matches.length !== NAMES.length) {
  console.error(`Expected ${NAMES.length} images, found ${matches.length}. Aborting.`)
  process.exit(1)
}

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'images', 'landing')
mkdirSync(outDir, { recursive: true })

for (const [i, [, data]] of matches.entries()) {
  const file = join(outDir, `${NAMES[i]}.webp`)
  if (existsSync(file)) {
    console.log('skip (exists)', file)
    continue
  }
  await sharp(Buffer.from(data, 'base64')).webp({ quality: 80 }).toFile(file)
  console.log('wrote', file)
}
