/**
 * Pull new results + full box scores from ESPN and recompute every player's
 * season stats, season highs, starts, games missed and newcomer "firsts".
 *
 *   npm run update-games            # games through Jan 5, 2027 (test scope)
 *   npm run update-games -- --all   # include games after the test
 *   npm run update-games -- --force # re-fetch games that were already synced
 *
 * Facts you verified by hand are never overwritten. Cards are regenerated afterwards.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { updateFromEspn } from '../src/lib/espn';
import { generateCards } from '../src/lib/generate';
import type { Dataset } from '../src/types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = (f: string) => path.join(root, 'data', f);
const read = (f: string) => JSON.parse(fs.readFileSync(file(f), 'utf8'));
const write = (f: string, d: unknown) => fs.writeFileSync(file(f), JSON.stringify(d, null, 2) + '\n');

const ds: Dataset = { players: read('players.json'), staff: read('staff.json'), games: read('games.json'), media: read('media.json'), questions: read('questions.json') };
const args = process.argv.slice(2);

const { ds: out, log, changedGames } = await updateFromEspn(ds, {
  all: args.includes('--all'),
  force: args.includes('--force'),
  fetchJson: async (url) => {
    const r = await fetch(url, { headers: { 'User-Agent': 'kville-tenting-trainer' } });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.json();
  },
});

write('games.json', out.games);
write('players.json', out.players);
out.questions.generated = generateCards(out).filter((c) => c.kind !== 'custom');
out.questions.generatedAt = new Date().toISOString();
write('questions.json', out.questions);

console.log(log.join('\n'));
console.log(`\n${changedGames.length} game(s) updated · ${out.questions.generated.length} cards regenerated`);
