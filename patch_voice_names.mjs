import fs from 'fs';
let c = fs.readFileSync('src/components/ReaderView.tsx', 'utf-8');

c = c.replace("{v.name} ({v.language})", "{v.name === 'faber' ? 'Felipe (Offline)' : v.name === 'edresson' ? 'Edresson (Offline)' : v.name} ({v.language})");

fs.writeFileSync('src/components/ReaderView.tsx', c);
