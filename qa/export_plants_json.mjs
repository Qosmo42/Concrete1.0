import fs from 'node:fs';
import { PLANTS } from '../app/data/plants.js';

const rows = PLANTS.map((p, index) => ({
  index: index + 1,
  id: p.id,
  name: p.name,
  season: p.season,
  type: p.type,
  growMin: p.growMin,
  days: p.days,
  desc: p.desc,
  art: p.art,
}));

fs.writeFileSync('qa/plants-export.json', JSON.stringify(rows, null, 2), 'utf8');
console.log(`exported=${rows.length}`);
