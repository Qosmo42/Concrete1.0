#!/usr/bin/env node
// Isleforge CLI. Examples:
//   node bin/isleforge.js --sample --out assets/isleforge.svg
//   GITHUB_TOKEN=... node bin/isleforge.js --user PatelPrem21 --theme nightfall --out out.svg --json data/world.json
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { fetchWorld } from '../src/data/github.js';
import { sampleWorld } from '../src/data/sample.js';
import { normalize } from '../src/data/normalize.js';
import { buildWorld } from '../src/mapping.js';
import { renderSvg } from '../src/svg/render.js';
import { THEMES, DEFAULT_THEME } from '../src/themes.js';

const HELP = `Usage: isleforge (--user <login> | --sample | --data <file>) [options]

  --user <login>     GitHub username (needs GITHUB_TOKEN in the environment)
  --sample           Use deterministic SAMPLE data, no network
  --data <file>      Re-render from a saved data JSON (from --json), no network
  --seed <text>      Seed for --sample (default "isleforge")
  --today <date>     Treat YYYY-MM-DD as today (default: today in UTC; sample default 2026-12-19)
  --theme <name>     ${Object.keys(THEMES).join(' | ')} | all  (default ${DEFAULT_THEME})
  --out <file.svg>   SVG output path. With --theme all, one file per theme ("-<theme>.svg")
                     plus the default theme at the bare path
  --json <file>      Also write the normalised data used by the web page
  -h, --help         Show this help`;

async function write(path, content) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
  console.log(`wrote ${path}`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      user: { type: 'string' }, sample: { type: 'boolean' }, seed: { type: 'string' },
      today: { type: 'string' }, theme: { type: 'string' }, out: { type: 'string' },
      json: { type: 'string' }, data: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || (!values.user && !values.sample && !values.data)) {
    console.log(HELP);
    process.exit(values.help ? 0 : 1);
  }
  const data = values.data
    ? normalize(JSON.parse(await readFile(values.data, 'utf8')))
    : values.sample
    ? sampleWorld({ seed: values.seed, ...(values.today ? { today: values.today } : {}) })
    : await fetchWorld(values.user, values.today ? { today: values.today } : {});
  const world = buildWorld(data);
  const s = world.stats;
  console.log(`${data.isSample ? '[SAMPLE] ' : ''}${s.total} contributions · longest ${s.longestStreak.length}d · current ${s.currentStreak.length}d`);

  if (values.json) await write(values.json, `${JSON.stringify(data, null, 1)}\n`);
  const themes = values.theme === 'all' ? Object.keys(THEMES) : [values.theme ?? DEFAULT_THEME];
  const out = values.out ?? 'isleforge.svg';
  for (const t of themes) {
    const path = values.theme === 'all' ? out.replace(/\.svg$/i, '') + `-${t}.svg` : out;
    await write(path, `${renderSvg(world, { theme: t })}\n`);
  }
  // With --theme all, the bare --out path gets the default (light + dark safe) theme.
  if (values.theme === 'all') await write(out, `${renderSvg(world, { theme: DEFAULT_THEME })}\n`);
}

main().catch((err) => {
  console.error(`isleforge: ${err.message}`); // messages are already redacted
  process.exit(1);
});
