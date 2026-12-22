// Looks for real secrets in the server log, tracked files and the whole git history.
// Prints only names and counts, never a secret. Run: npm run scan
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const secrets = new Map();
const add = (name, value) => { if (typeof value === 'string' && value.length >= 12) secrets.set(value, name); };
add('wallet seed', process.env.PULSE_SEED);
add('seed words', process.env.PULSE_SEED?.split(' ').slice(0, 4).join(' '));
add('owner seed', process.env.OWNER_SEED);
add('owner seed words', process.env.OWNER_SEED?.split(' ').slice(0, 4).join(' '));
add('Overpay key', process.env.OVERPAY_TOKEN);
if (existsSync('data/vaults.json')) {
  for (const v of JSON.parse(readFileSync('data/vaults.json', 'utf8'))) {
    for (const f of ['halfB', 'ownerSecret', 'recipientAuth', 'ciphertext', 'duressRule']) add(f, v[f]);
    add('memo', `PULSE1 ${v.id}`);
  }
  for (const f of readdirSync('data').filter((n) => /^[a-z]+\.json$/.test(n))) {
    const d = JSON.parse(readFileSync(`data/${f}`, 'utf8'));
    add('half A', d.halfA);
    add('ownerSecret', d.ownerSecret);
  }
}
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const places = {
  'server log': existsSync('data/server.log') ? readFileSync('data/server.log', 'utf8') : '',
  'tracked files': git('ls-files').trim().split('\n').filter((f) => existsSync(f)).map((f) => readFileSync(f, 'utf8')).join('\n'),
  'git history': git('log', '-p', '--all'),
};
// The example alarm rule is public: it is a placeholder in the form and a test value.
const PUBLIC = new Set(['If I mention rain, I am being forced.']);
let found = 0;
for (const [place, body] of Object.entries(places)) {
  const hits = [...secrets].filter(([value]) => !PUBLIC.has(value) && body.includes(value)).map(([, name]) => name);
  found += hits.length;
  console.log(`${place}: ${body.length} characters, ${hits.length ? `FOUND ${[...new Set(hits)].join(', ')}` : 'clean'}`);
}
const tracked = git('ls-files').split('\n').filter((f) => /^(\.env|data\/)/.test(f));
console.log(`secrets checked: ${secrets.size}; private files tracked by git: ${tracked.length}`);
process.exit(found || tracked.length ? 1 : 0);
