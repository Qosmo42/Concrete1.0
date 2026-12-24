// Converts an image to WebP, optionally cropping edges first.
// Usage: node scripts/to-webp.mjs <input> <output.webp> [--crop top,right,bottom,left] [--width 800] [--quality 80]
import sharp from 'sharp'

const [input, output, ...rest] = process.argv.slice(2)
if (!input || !output) {
  console.error('Usage: node scripts/to-webp.mjs <input> <output.webp> [--crop t,r,b,l] [--width N] [--quality N]')
  process.exit(1)
}

const opt = (name, fallback) => {
  const i = rest.indexOf(`--${name}`)
  return i === -1 ? fallback : rest[i + 1]
}

const [top, right, bottom, left] = opt('crop', '0,0,0,0').split(',').map(Number)
const width = Number(opt('width', 800))
const quality = Number(opt('quality', 80))

const { width: w, height: h } = await sharp(input).metadata()
const info = await sharp(input)
  .extract({ left, top, width: w - left - right, height: h - top - bottom })
  .resize({ width, withoutEnlargement: true })
  .webp({ quality })
  .toFile(output)

console.log(`${output}  ${info.width}x${info.height}  ${(info.size / 1024).toFixed(1)} KB`)
