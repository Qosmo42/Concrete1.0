/**
 * Regenerates the auto-built portion of data/questions.json from the structured data.
 *   npm run generate-cards
 * Custom cards in questions.json → "custom" are preserved.
 * (The app also generates cards live from the data, so this is a snapshot for sharing/export.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateCards } from '../src/lib/generate';
import type { Dataset } from '../src/types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8'));

const ds: Dataset = {
  players: read('players.json'),
  staff: read('staff.json'),
  games: read('games.json'),
  media: read('media.json'),
  questions: read('questions.json'),
};

const cards = generateCards(ds).filter((c) => c.kind !== 'custom');
ds.questions.generated = cards;
ds.questions.generatedAt = new Date().toISOString();
fs.writeFileSync(path.join(root, 'data', 'questions.json'), JSON.stringify(ds.questions, null, 2) + '\n');

const byCat = cards.reduce<Record<string, number>>((m, c) => ((m[c.category] = (m[c.category] ?? 0) + 1), m), {});
console.log(`Generated ${cards.length} cards (+${ds.questions.custom.length} custom) → data/questions.json`);
console.table(byCat);
console.log(`Flagged needsVerification: ${cards.filter((c) => c.needsVerification).length}`);
