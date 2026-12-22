import fs from 'fs';
let c = fs.readFileSync('src/components/ReaderView.tsx', 'utf-8');
c = c.replace('title="Retroceder 10s"\n            >\n              <RotateCcw className="w-5 h-5 -scale-x-100" />', 'title="Retroceder 10s"\n            >\n              <RotateCcw className="w-5 h-5" />');
c = c.replace('title="Avançar 10s"\n            >\n              <RotateCcw className="w-5 h-5" />', 'title="Avançar 10s"\n            >\n              <RotateCcw className="w-5 h-5 -scale-x-100" />');
fs.writeFileSync('src/components/ReaderView.tsx', c);
