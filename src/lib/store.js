import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve('data');
const FILE = path.join(DIR, 'db.json');
fs.mkdirSync(DIR, { recursive: true });

let db = { counter: 0, tickets: {}, blacklist: [] };
try {
  db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
} catch {}

let timer = null;
function write() {
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}
function save() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; write(); }, 300);
}
process.on('exit', () => { try { write(); } catch {} });

export const store = {
  nextNumber() { db.counter += 1; save(); return db.counter; },
  get: (channelId) => db.tickets[channelId],
  set(ticket) { db.tickets[ticket.channelId] = ticket; save(); },
  all: () => Object.values(db.tickets),
  openByUser: (guildId, userId) =>
    Object.values(db.tickets).filter((t) => t.guildId === guildId && t.userId === userId && t.status === 'open'),
  isBlacklisted: (id) => db.blacklist.includes(id),
  blacklist(id, on) {
    db.blacklist = db.blacklist.filter((x) => x !== id);
    if (on) db.blacklist.push(id);
    save();
  },
};
