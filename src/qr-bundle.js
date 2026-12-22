// Serves the "qrcode" package to the browser as one ES module, without a build tool.
// The QR code of the recipient card must be drawn in the browser: it contains half A.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

let cached;
export function qrBundle() {
  if (cached) return cached;
  const modules = {};
  const add = (path) => {
    if (modules[path]) return;
    modules[path] = 'pending';
    const require = createRequire(path);
    const source = readFileSync(path, 'utf8').replace(/require\(['"]([^'"]+)['"]\)/g, (_, name) => {
      const target = require.resolve(name);
      add(target);
      return `require(${JSON.stringify(target.split('node_modules/').pop())})`;
    });
    modules[path] = source;
  };
  const root = createRequire(import.meta.url);
  const dir = root.resolve('qrcode').replace(/index\.js$/, '');
  for (const f of ['core/qrcode.js', 'renderer/svg-tag.js']) add(dir + f);
  const body = Object.entries(modules)
    .map(([p, src]) => `${JSON.stringify(p.split('node_modules/').pop())}:(module,exports,require)=>{${src}\n}`).join(',\n');
  cached = `// qrcode and dijkstrajs, MIT licence\nconst defs={${body}};const cache={};
function require(n){if(!cache[n]){cache[n]={exports:{}};defs[n](cache[n],cache[n].exports,require);}return cache[n].exports;}
const core=require('qrcode/lib/core/qrcode.js'),svg=require('qrcode/lib/renderer/svg-tag.js');
export const qrSvg=(text)=>svg.render(core.create(text,{errorCorrectionLevel:'M'}),{margin:2,color:{dark:'#14213d',light:'#ffffff'}});\n`;
  return cached;
}
