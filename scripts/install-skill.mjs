import { access, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path.join(root, 'skills', 'structure-viewer');
const cli = path.join(root, 'tools', 'sv.mjs');

async function install(args) {
  if (args.length && !(args.length === 2 && args[0] === '--dest' && args[1].trim())) {
    throw new Error('用法：node scripts/install-skill.mjs [--dest <完整的 Skill 目录>]');
  }
  const dest = args.length ? path.resolve(args[1]) : path.join(homedir(), '.agents', 'skills', 'structure-viewer');
  const metadata = path.join(source, 'agents', 'openai.yaml');
  const template = await readFile(path.join(source, 'SKILL.md'), 'utf8');
  if (!template.includes('{{VIEWER_CLI}}')) throw new Error('未找到工作台路径占位符，请检查模板。');
  await Promise.all([cli, metadata, path.join(root, 'server.mjs')].map(file => access(file)));
  // The CLI path appears inside a PowerShell single-quoted string in the skill.
  const skill = template.replaceAll('{{VIEWER_CLI}}', () => cli.replaceAll("'", "''"));
  await mkdir(path.dirname(dest), { recursive: true });
  try {
    await mkdir(dest);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`目标已存在，未覆盖：${dest}\n如需换位置或更新，请先将原 Skill 移到技能目录外备份。`);
    throw error;
  }
  await mkdir(path.join(dest, 'agents'));
  await copyFile(metadata, path.join(dest, 'agents', 'openai.yaml'));
  await writeFile(path.join(dest, 'SKILL.md'), skill, { flag: 'wx' });
  console.log(`已安装 Structure Viewer Skill：${dest}\n工作台：${root}\n请保留工作台文件夹并在新对话中使用。`);
}

install(process.argv.slice(2)).catch(error => {
  console.error(`安装失败：${error.message}`);
  process.exitCode = 1;
});
