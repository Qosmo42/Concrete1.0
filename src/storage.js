const fs = require('node:fs/promises');
const path = require('node:path');
const { resource } = require('./config');

const file = path.join(__dirname, '..', 'data', `${resource}.json`);
let pending = Promise.resolve();

async function readAll() {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await fs.mkdir(path.dirname(file), { recursive: true });
    try {
      await fs.writeFile(file, '[]', { flag: 'wx' });
    } catch (writeError) {
      if (writeError.code !== 'EEXIST') throw writeError;
    }
    return JSON.parse(await fs.readFile(file, 'utf8'));
  }
}

function change(mutator) {
  const operation = pending.then(async () => {
    const records = await readAll();
    const outcome = await mutator(records);
    if (outcome.save) await fs.writeFile(file, JSON.stringify(records, null, 2) + '\n');
    return outcome;
  });
  pending = operation.catch(() => {});
  return operation;
}

module.exports = { readAll, change };
