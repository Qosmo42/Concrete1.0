import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const banner = `/*! yShabbat v${pkg.version} | MIT License | https://www.journey.co.il/yshabbat */`;

await build({
  entryPoints: ['src/yshabbat.js'],
  outfile: 'dist/yshabbat.min.js',
  bundle: false,
  minify: true,
  legalComments: 'none',
  target: ['es2017'],
  banner: { js: banner }
});

console.log(`Built dist/yshabbat.min.js (v${pkg.version})`);
