#!/usr/bin/env node
/**
 * 网上柳州 · 存量违规昵称 / 账号名 / 个人资料巡检与清洗脚本
 *
 * 默认只读扫描（--dry-run），不会改动数据库；确认命中清单后加 --apply 执行清洗，
 * 并自动为每位被清洗昵称的玩家赠送 1 次免费改名机会（rename_chances = 1）。
 *
 * 用法示例（在服务器或本地执行）：
 *   # 1. 只读排查（读取服务器 /etc/liuzhou-online/tms.env 中的 TMS 密钥）
 *   node scripts/moderate-existing-names.mjs --dry-run --env-file /etc/liuzhou-online/tms.env
 *
 *   # 2. 执行清洗并赠送 1 次免费改名机会（不会破坏 users.id / username_key 主键）
 *   node scripts/moderate-existing-names.mjs --apply --env-file /etc/liuzhou-online/tms.env
 *
 *   # 3. 单独清洗指定居民（支持 userId / username / residentNo）
 *   node scripts/moderate-existing-names.mjs --apply --only-user 45020220260123 --env-file /etc/liuzhou-online/tms.env
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSqliteStore } from '../server/SqliteStore.mjs';
import { createContentModerator, makeSafeResidentName } from '../server/ContentModeration.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    apply: false,
    dataDir: process.env.DATA_DIR || path.join(PROJECT_ROOT, 'server', 'data'),
    envFile: '',
    concurrency: 4,
    grantChances: 1,
    onlyUser: '',
    includeAuthor: false,
    reportPath: '',
    reason: '原昵称触发内容合规治理，已重置为默认市民昵称，系统已赠送 1 次免费改名机会',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--apply') opts.apply = true;
    else if (a === '--dry-run') opts.apply = false;
    else if (a === '--include-author') opts.includeAuthor = true;
    else if (a === '--data-dir' && argv[i + 1]) opts.dataDir = path.resolve(argv[++i]);
    else if (a === '--env-file' && argv[i + 1]) opts.envFile = path.resolve(argv[++i]);
    else if (a === '--concurrency' && argv[i + 1]) opts.concurrency = Math.max(1, Math.min(12, Number(argv[++i]) || 4));
    else if (a === '--grant-chances' && argv[i + 1]) opts.grantChances = Math.max(0, Math.floor(Number(argv[++i]) || 1));
    else if (a === '--only-user' && argv[i + 1]) opts.onlyUser = String(argv[++i]).trim();
    else if (a === '--report' && argv[i + 1]) opts.reportPath = path.resolve(argv[++i]);
    else if (a === '--reason' && argv[i + 1]) opts.reason = String(argv[++i]).trim();
  }
  return opts;
}

function loadEnvFile(filePath) {
  const out = { ...process.env };
  if (!filePath || !fs.existsSync(filePath)) return out;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      out[key] = val;
    }
  }
  return out;
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const runners = [];
  for (let i = 0; i < Math.min(concurrency, items.length); i++) {
    runners.push(next());
  }
  await Promise.all(runners);
  return results;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const mergedEnv = loadEnvFile(opts.envFile);
  const store = createSqliteStore({ dataDir: opts.dataDir });
  const moderator = createContentModerator({ dataDir: opts.dataDir, env: mergedEnv });

  try {
    const allUsers = store.listAllUsersForModeration();
    const targetUsers = allUsers.filter((u) => {
      if (!opts.includeAuthor && u.role === 'author') return false;
      if (opts.onlyUser) {
        const needle = opts.onlyUser.toLowerCase();
        return (
          u.id.toLowerCase() === needle ||
          u.usernameKey.toLowerCase() === needle ||
          u.residentNo.toLowerCase() === needle
        );
      }
      return true;
    });

    console.log(
      `[sweep] Mode=${opts.apply ? 'APPLY' : 'DRY-RUN'} | DataDir=${opts.dataDir} | TMS=${moderator.tmsEnabled ? `ENABLED(${moderator.getStats().region})` : 'LOCAL-ONLY'} | Users=${targetUsers.length}`
    );

    const flaggedList = [];
    let transientErrors = 0;

    await runPool(targetUsers, opts.concurrency, async (u) => {
      const safeName = makeSafeResidentName(u.residentNo, u.id);
      const hits = [];

      const checkField = async (fieldName, value, scene) => {
        const v = String(value || '').trim();
        if (!v) return false;
        // 已经是系统默认安全市民编号昵称时跳过
        if (fieldName === 'profileName' && v === safeName) return false;
        if (fieldName === 'title' && v === '柳州新市民') return false;
        const res = await moderator.moderateText(v, { scene, userId: u.id });
        if (!res.ok) {
          if (res.transientError) {
            transientErrors++;
            return false;
          }
          hits.push({
            field: fieldName,
            value: v,
            source: res.source,
            label: res.label || 'Blocked',
            subLabel: res.subLabel || '',
            suggestion: res.suggestion || 'Block',
          });
          return true;
        }
        return false;
      };

      const usernameHit = await checkField('username', u.username, 'username');
      const profileNameHit = await checkField('profileName', u.profileName, 'nickname');
      const bioHit = await checkField('bio', u.bio, 'profile');
      const homeSchoolHit = await checkField('homeSchool', u.homeSchool, 'profile');
      const titleHit = await checkField('title', u.title, 'profile');

      if (hits.length > 0) {
        const needsRenameReset = profileNameHit || (usernameHit && (!u.profileName || u.profileName === u.username));
        flaggedList.push({
          userId: u.id,
          residentNo: u.residentNo,
          username: u.username,
          profileName: u.profileName,
          safeName,
          usernameHit,
          profileNameHit,
          bioHit,
          homeSchoolHit,
          titleHit,
          needsRenameReset,
          hits,
        });
      }
    });

    console.log(`[sweep] Scanned ${targetUsers.length} users -> Flagged ${flaggedList.length} users (transientErrors=${transientErrors})`);

    if (flaggedList.length > 0) {
      console.table(
        flaggedList.map((f) => ({
          residentNo: f.residentNo,
          userId: f.userId,
          fields: f.hits.map((h) => `${h.field}(${h.source}:${h.label})`).join(', '),
          resetTo: f.needsRenameReset ? f.safeName : '(keep)',
          grantRename: f.needsRenameReset ? opts.grantChances : 0,
        }))
      );
    }

    if (opts.reportPath) {
      fs.writeFileSync(opts.reportPath, JSON.stringify({
        generatedAt: new Date().toISOString(),
        mode: opts.apply ? 'apply' : 'dry-run',
        tmsEnabled: moderator.tmsEnabled,
        scanned: targetUsers.length,
        flaggedCount: flaggedList.length,
        items: flaggedList,
      }, null, 2), 'utf8');
      console.log(`[sweep] Report written to ${opts.reportPath}`);
    }

    if (opts.apply && flaggedList.length > 0) {
      let applied = 0;
      for (const item of flaggedList) {
        const res = store.forceModeratePlayerName(item.userId, {
          safeName: item.needsRenameReset ? item.safeName : item.profileName || item.safeName,
          reason: item.needsRenameReset ? opts.reason : '',
          grantRenameChance: item.needsRenameReset ? opts.grantChances : 0,
          flagUsername: item.usernameHit,
          cleanBio: item.bioHit,
          cleanHomeSchool: item.homeSchoolHit,
          cleanTitle: item.titleHit,
        });
        if (res.ok) applied++;
      }
      console.log(`[sweep] APPLIED successfully to ${applied}/${flaggedList.length} users. Affected users now have ${opts.grantChances} free rename chance(s).`);
    } else if (!opts.apply && flaggedList.length > 0) {
      console.log('[sweep] DRY-RUN complete. Re-run with --apply to clean flagged records and grant free rename chances.');
    }
  } finally {
    store.close();
  }
}

main().catch((err) => {
  console.error('[sweep] Fatal error:', err);
  process.exit(1);
});
