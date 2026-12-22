import fs from 'fs';
console.log(fs.readFileSync('src/components/ReaderView.tsx', 'utf-8').split('\n').slice(510, 520).map(l => l.length));
