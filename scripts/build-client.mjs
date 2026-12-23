/**
 * Empacota o cliente com o helper oficial da skill
 * dsh-plugin-standards, localizado por DSH_SKILLS_ROOT, pelo
 * checkout irmão kara-dsh-skills ou pelo caminho deste ambiente
 * de desenvolvimento. O dist gerado é commitado; quem só instala
 * o plugin não precisa rodar este script.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [
  process.env.DSH_SKILLS_ROOT,
  '/root/Ambiente/kara-dsh-skills',
  join(rootDir, '..', 'kara-dsh-skills'),
  join(rootDir, '..', '..', 'kara-dsh-skills'),
].filter(Boolean);

const helper = candidates
  .map((base) => join(base, 'skills', 'dsh-plugin-standards', 'scripts', 'build-client.mjs'))
  .find((candidate) => existsSync(candidate));

if (!helper) {
  console.error('build-client: helper da skill não encontrado. Defina DSH_SKILLS_ROOT para o checkout dsh-skills.');
  process.exit(2);
}

const args = [
  helper,
  '--entry',
  'src/client/entry.js',
  '--out',
  'dist/client.js',
  '--id',
  'dsh-placas-preco',
];
if (process.argv.includes('--check')) args.push('--check');

const result = spawnSync(process.execPath, args, { cwd: rootDir, stdio: 'inherit' });
process.exit(result.status ?? 2);
