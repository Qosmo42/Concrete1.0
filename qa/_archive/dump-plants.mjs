import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
const root = process.argv[2];
const mod = await import(pathToFileURL(path.join(root, 'app/data/plants.js')).href);
fs.writeFileSync(path.join(root, 'qa/plants-dump.json'), JSON.stringify(mod.PLANTS, null, 2), 'utf8');
console.log(JSON.stringify({ count: mod.PLANTS.length }));
