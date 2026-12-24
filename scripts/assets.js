// Local viewer and math assets are packaged. Compilers are external tools.
const fs = require('node:fs')
fs.mkdirSync('vendor', { recursive: true })
fs.copyFileSync('node_modules/pdfjs-dist/LICENSE', 'vendor/pdfjs-LICENSE')
// Keep the bundled browser polyfills for older supported VS Code webviews.
for (const module of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
  fs.copyFileSync('node_modules/pdfjs-dist/legacy/build/' + module, 'vendor/' + module)
}
fs.copyFileSync('node_modules/@mathjax/src/LICENSE', 'vendor/mathjax-LICENSE')
// Use the self-contained TeX outlines instead of loading font ranges on demand.
require('esbuild').buildSync({
  entryPoints: ['scripts/math-worker.mjs'],
  bundle: true,
  minify: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: 'vendor/math-worker.cjs',
  alias: { '#default-font/svg/default.js': '@mathjax/mathjax-tex-font/js/svg/default.js' },
})
