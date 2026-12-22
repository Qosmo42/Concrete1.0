import fs from 'node:fs';
import path from 'node:path';

const FILE = path.resolve('data', 'guilds.json');
let db = {};

try {
  db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch {
  db = {};
}

function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}

export const DEFAULTS = {
  enabled: false,
  language: 'en',
  theme: 'gold',
  welcomeChannel: null,
  goodbyeChannel: null,
  autoRole: null,
  dm: false,
  animated: true,
  rulesChannel: null,
  rolesChannel: null,
  title: null,
  message: null,
  goodbyeMessage: null,
};

export function getGuild(id) {
  return { ...DEFAULTS, ...(db[id] || {}) };
}

export function updateGuild(id, patch) {
  db[id] = { ...getGuild(id), ...patch };
  save();
  return db[id];
}

export function removeGuild(id) {
  delete db[id];
  save();
}
