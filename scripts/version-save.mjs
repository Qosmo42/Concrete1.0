#!/usr/bin/env node
/**
 * 3D柳州O2O 版本存档与无痛回滚工具
 *
 * 用法：
 *   npm run save -- [存档名] [备注]      保存当前版本为可回滚存档点（Git Annotated Tag）
 *   npm run saves                       列出所有已保存的稳定版本与自动备份
 *   npm run restore -- <存档名>          无痛回滚到指定存档（回滚前自动存一份“后悔药”）
 *   npm run save:diff -- [存档名]        查看当前代码与指定存档相比改了哪些文件
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const AUTO_BACKUP_PREFIX = 'auto-before-restore/';
const FORBIDDEN_STAGE_PATTERNS = [
  /(^|\/)\.secrets(\/|$)/,
  /^server\/data\//,
  /(^|\/)\.env($|\.)/,
  /\.(pem|key)$/i,
];

function git(args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, {
      cwd: PROJECT_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
    }).trimEnd();
  } catch (err) {
    if (allowFail) return null;
    const stderr = (err.stderr || err.message || '').toString().trim();
    throw new Error(`git ${args.join(' ')} 失败:\n${stderr}`);
  }
}

function ensureGitRepo() {
  const inside = git(['rev-parse', '--is-inside-work-tree'], { allowFail: true });
  if (inside !== 'true') {
    console.error('❌ 当前目录还不是 Git 仓库，请先运行 git init。');
    process.exit(1);
  }
  const name = git(['config', '--get', 'user.name'], { allowFail: true });
  const email = git(['config', '--get', 'user.email'], { allowFail: true });
  if (!name) git(['config', 'user.name', 'Liuzhou3D Dev']);
  if (!email) git(['config', 'user.email', 'dev@liuzhou-online.local']);
}

function hasCommits() {
  return git(['rev-parse', '--verify', 'HEAD'], { allowFail: true }) !== null;
}

function getCurrentBranch() {
  return git(['symbolic-ref', '--short', 'HEAD'], { allowFail: true });
}

function formatTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

function sanitizeTagName(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/\s+/g, '-');
  s = s.replace(/[~^:?*\[\\@{}\x00-\x1f\x7f]+/g, '-');
  s = s.replace(/\.{2,}/g, '.');
  s = s.replace(/-{2,}/g, '-');
  s = s.replace(/^[./-]+|[./-]+$/g, '');
  if (s.endsWith('.lock')) s = s.slice(0, -5);
  return s;
}

function tagExists(tagName) {
  return git(['rev-parse', '--verify', '--quiet', `refs/tags/${tagName}`], { allowFail: true }) !== null;
}

function getWorkingTreeStatus() {
  const out = git(['status', '--porcelain=v1', '-uall']);
  if (!out) return [];
  return out.split('\n').filter(Boolean);
}

function assertNoSecretsStaged() {
  const staged = git(['diff', '--cached', '--name-only']);
  if (!staged) return;
  const bad = staged
    .split('\n')
    .filter(Boolean)
    .filter((f) => FORBIDDEN_STAGE_PATTERNS.some((re) => re.test(f)));
  if (bad.length > 0) {
    git(['reset', '--quiet'], { allowFail: true });
    console.error('❌ 安全拦截：检测到敏感文件或运行期数据被暂存，已自动取消本次操作！');
    for (const f of bad) console.error(`   - ${f}`);
    console.error('   请检查 .gitignore 配置后再重试。');
    process.exit(1);
  }
}

function listAllTags() {
  const fmt = '%(refname:short)%09%(creatordate:format:%Y-%m-%d %H:%M)%09%(objectname:short)%09%(*objectname:short)%09%(contents:subject)';
  const out = git(['for-each-ref', '--sort=-creatordate', `--format=${fmt}`, 'refs/tags']);
  if (!out) return [];
  return out
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, date, objSha, derefSha, ...rest] = line.split('\t');
      const commitSha = derefSha || objSha;
      const tree = git(['rev-parse', `${name}^{tree}`], { allowFail: true }) || '';
      return {
        name,
        date,
        sha: commitSha,
        tree,
        note: rest.join('\t').trim(),
        isAuto: name.startsWith(AUTO_BACKUP_PREFIX),
      };
    });
}

function createUniqueAutoTagName() {
  const base = `${AUTO_BACKUP_PREFIX}${formatTimestamp()}`;
  if (!tagExists(base)) return base;
  for (let i = 2; i < 100; i++) {
    const candidate = `${base}-${i}`;
    if (!tagExists(candidate)) return candidate;
  }
  return `${base}-${Date.now()}`;
}

function cmdSave(args) {
  ensureGitRepo();
  const branch = getCurrentBranch();
  if (hasCommits() && !branch) {
    console.error('❌ 当前处于游离 HEAD 状态，请先切回主分支（git checkout main）后再存档。');
    process.exit(1);
  }

  const rawName = args[0] || `save-${formatTimestamp()}`;
  const note = args.slice(1).join(' ').trim();
  const tagName = sanitizeTagName(rawName);

  if (!tagName) {
    console.error(`❌ 存档名无效：「${rawName}」`);
    process.exit(1);
  }

  const valid = git(['check-ref-format', `refs/tags/${tagName}`], { allowFail: true });
  if (valid === null) {
    console.error(`❌ 存档名不符合 Git 标签规范：「${tagName}」，请换一个名字（如 v1.1-stable）。`);
    process.exit(1);
  }

  if (tagExists(tagName)) {
    console.error(`❌ 存档「${tagName}」已经存在！为防覆盖旧版本，请换一个新名字（如 ${tagName}-2）。`);
    process.exit(1);
  }

  git(['add', '-A']);
  assertNoSecretsStaged();

  const stagedFiles = git(['diff', '--cached', '--name-only']);
  let createdCommit = false;
  if (!hasCommits() || stagedFiles) {
    const commitMsg = note ? `save(${tagName}): ${note}` : `save(${tagName}): 保存稳定版本`;
    git(['commit', '-m', commitMsg]);
    createdCommit = true;
  }

  const tagMsg = note || `稳定版本存档 ${tagName}`;
  git(['tag', '-a', tagName, '-m', tagMsg]);

  const headSha = git(['rev-parse', '--short', 'HEAD']);
  const trackedCount = git(['ls-files']).split('\n').filter(Boolean).length;

  console.log('');
  console.log(`✅ 存档成功！【${tagName}】`);
  console.log(`   提交编号：${headSha}${createdCommit ? '（已记录最新改动）' : '（当前无新改动，已直接标记当前版本）'}`);
  console.log(`   存档备注：${tagMsg}`);
  console.log(`   受保护文件数：${trackedCount} 个`);
  console.log('');
  console.log(`   👉 以后任何时候想回到这个版本，只需运行：`);
  console.log(`      npm run restore -- ${tagName}`);
  console.log('');
}

function cmdList() {
  ensureGitRepo();
  const branch = getCurrentBranch() || '(游离状态)';
  const dirty = getWorkingTreeStatus();
  const headTree = hasCommits() ? git(['rev-parse', 'HEAD^{tree}'], { allowFail: true }) : '';
  const all = listAllTags();
  const manual = all.filter((t) => !t.isAuto);
  const auto = all.filter((t) => t.isAuto);

  console.log('');
  console.log(`📦 版本存档列表（当前分支：${branch}）`);
  if (dirty.length > 0) {
    console.log(`   ⚠️  当前工作区有 ${dirty.length} 处未存档改动（运行 npm run save -- 名字 即可保存）`);
  } else {
    console.log(`   ✨ 当前工作区干净（无未存档改动）`);
  }

  console.log('');
  console.log('── 手动保存的稳定版本 ─────────────────────────────');
  if (manual.length === 0) {
    console.log('   （暂无手动存档，运行 npm run save -- v1.0-baseline 创建第一个）');
  } else {
    for (const t of manual) {
      const isCurrent = headTree && t.tree === headTree && dirty.length === 0;
      const badge = isCurrent ? ' ◀ 当前版本' : '';
      const noteText = t.note ? ` — ${t.note}` : '';
      console.log(`   • ${t.name}  [${t.date}]  (${t.sha})${noteText}${badge}`);
    }
  }

  if (auto.length > 0) {
    console.log('');
    console.log('── 回滚前自动备份（后悔药，最近 10 条）────────────');
    for (const t of auto.slice(0, 10)) {
      const isCurrent = headTree && t.tree === headTree && dirty.length === 0;
      const badge = isCurrent ? ' ◀ 当前版本' : '';
      const noteText = t.note ? ` — ${t.note}` : '';
      console.log(`   • ${t.name}  [${t.date}]  (${t.sha})${noteText}${badge}`);
    }
    if (auto.length > 10) {
      console.log(`   ... 其余 ${auto.length - 10} 条自动备份可用 git tag -l "${AUTO_BACKUP_PREFIX}*" 查看`);
    }
  }

  console.log('');
  console.log('常用命令：');
  console.log('   存档：npm run save -- 存档名 备注');
  console.log('   回档：npm run restore -- 存档名');
  console.log('   对比：npm run save:diff -- 存档名');
  console.log('');
}

function cmdRestore(args) {
  ensureGitRepo();
  if (!hasCommits()) {
    console.error('❌ 仓库里还没有任何存档。');
    process.exit(1);
  }

  const branch = getCurrentBranch();
  if (!branch) {
    console.error('❌ 当前处于游离 HEAD 状态，请先切回主分支（git checkout main）后再回滚。');
    process.exit(1);
  }

  const target = (args[0] || '').trim();
  if (!target) {
    console.error('❌ 请指定要回滚到的存档名，例如：npm run restore -- v1.0-baseline');
    cmdList();
    process.exit(1);
  }

  const targetCommit = git(['rev-parse', '--verify', `${target}^{commit}`], { allowFail: true });
  if (!targetCommit) {
    console.error(`❌ 找不到名为「${target}」的存档或版本！`);
    cmdList();
    process.exit(1);
  }

  const targetShort = git(['rev-parse', '--short', targetCommit]);
  const targetTree = git(['rev-parse', `${targetCommit}^{tree}`]);
  const headTree = git(['rev-parse', 'HEAD^{tree}']);
  const dirty = getWorkingTreeStatus();

  if (dirty.length === 0 && headTree === targetTree) {
    console.log(`✨ 当前代码已经与存档「${target}」(${targetShort}) 完全一致，无需回滚。`);
    return;
  }

  // 第一步：自动存一份“后悔药”备份，确保回滚前现场 100% 不会丢失
  let undoRef = '';
  if (dirty.length > 0) {
    git(['add', '-A']);
    assertNoSecretsStaged();
    const staged = git(['diff', '--cached', '--name-only']);
    if (staged) {
      git(['commit', '-m', `auto-backup: 回滚到 ${target} 前自动备份未保存改动`]);
    }
    undoRef = createUniqueAutoTagName();
    git(['tag', '-a', undoRef, '-m', `回滚到 ${target} 前自动备份（含未保存改动）`]);
  } else {
    const existingTagsOnHead = git(['tag', '--points-at', 'HEAD'])
      .split('\n')
      .filter(Boolean);
    if (existingTagsOnHead.length > 0) {
      undoRef = existingTagsOnHead[0];
    } else {
      undoRef = createUniqueAutoTagName();
      git(['tag', '-a', undoRef, '-m', `回滚到 ${target} 前自动备份`]);
    }
  }

  // 检查依赖文件是否会发生变化
  const changedBetween = git(['diff', '--name-only', 'HEAD', targetCommit])
    .split('\n')
    .filter(Boolean);
  const depsChanged = changedBetween.some((f) => f === 'package.json' || f === 'package-lock.json');

  // 第二步：原子切换整个工作区与暂存区为目标存档的精确快照（不动被忽略的密钥/数据库/node_modules）
  git(['read-tree', '-m', '-u', 'HEAD', targetTree]);

  // 第三步：在当前分支生成一条清晰的回滚记录（不产生游离 HEAD）
  const diffAfter = git(['diff', '--cached', '--name-only']);
  if (diffAfter) {
    git(['commit', '-m', `restore(${target}): 回滚到存档 ${target} (${targetShort})`]);
  }

  const newHeadSha = git(['rev-parse', '--short', 'HEAD']);

  console.log('');
  console.log(`✅ 已无痛回滚到版本【${target}】(${targetShort})！`);
  console.log(`   当前分支：${branch} (${newHeadSha})，涉及变更文件：${changedBetween.length} 个`);
  console.log(`   🛡️  回滚前现场已自动保存为：【${undoRef}】`);
  console.log(`      如果后悔了，随时运行：npm run restore -- ${undoRef}`);
  if (depsChanged) {
    console.log('');
    console.log('   ⚠️  检测到 package.json / package-lock.json 有变化，建议运行一次：npm install');
  }
  console.log('');
  console.log('   🌐 如需让线上服务器也同步回到此版本，请运行：npm run deploy');
  console.log('');
}

function cmdDiff(args) {
  ensureGitRepo();
  if (!hasCommits()) {
    console.log('仓库暂无提交。');
    return;
  }

  let target = (args[0] || '').trim();
  if (!target) {
    const manual = listAllTags().filter((t) => !t.isAuto);
    if (manual.length === 0) {
      target = 'HEAD';
    } else {
      target = manual[0].name;
    }
  }

  const verified = git(['rev-parse', '--verify', `${target}^{commit}`], { allowFail: true });
  if (!verified) {
    console.error(`❌ 找不到存档「${target}」`);
    process.exit(1);
  }

  const stat = git(['diff', '--stat', target]);
  const untracked = git(['ls-files', '--others', '--exclude-standard']);

  console.log('');
  console.log(`🔍 当前代码 vs 存档【${target}】的差异：`);
  console.log('');
  if (!stat && !untracked) {
    console.log('   ✨ 完全一致，没有任何改动！');
  } else {
    if (stat) console.log(stat);
    if (untracked) {
      console.log('');
      console.log('尚未纳入存档的新增文件：');
      for (const f of untracked.split('\n').filter(Boolean)) {
        console.log(`   + ${f}`);
      }
    }
  }
  console.log('');
}

function printHelp() {
  console.log(`
3D柳州O2O 版本存档与回滚工具

命令：
  npm run save -- [存档名] [备注]   保存当前状态为一个指定版本存档
  npm run saves                     查看所有已保存的稳定版本和自动备份
  npm run restore -- <存档名>       无痛回到指定版本（自动先存一份后悔药）
  npm run save:diff -- [存档名]     对比当前代码和某个存档改了哪些文件

示例：
  npm run save -- v1.0-baseline 当前可玩基线版
  npm run save -- v1.1-夜景优化前
  npm run restore -- v1.0-baseline
`);
}

const [, , cmd = 'help', ...rest] = process.argv;

try {
  switch (cmd) {
    case 'save':
      cmdSave(rest);
      break;
    case 'list':
    case 'saves':
    case 'ls':
      cmdList();
      break;
    case 'restore':
    case 'rollback':
    case 'checkout':
      cmdRestore(rest);
      break;
    case 'diff':
      cmdDiff(rest);
      break;
    case 'help':
    case '-h':
    case '--help':
      printHelp();
      break;
    default:
      console.error(`❌ 未知命令：${cmd}`);
      printHelp();
      process.exit(1);
  }
} catch (err) {
  console.error(`\n❌ 操作失败：${err.message}\n`);
  process.exit(1);
}
