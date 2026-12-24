import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');

/** 載入 src/shared.js 到獨立 vm context，方便直接測前後端共用純函式 */
export function loadShared() {
  const code = fs.readFileSync(path.join(ROOT, 'src/shared.js'), 'utf8');
  const ctx = { console, Date, Math, RegExp, Array, Object, String, Number, Boolean, Error, parseInt, isNaN, encodeURIComponent, decodeURIComponent };
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: 'src/shared.js' });
  return ctx;
}

/** 用 node:sqlite DatabaseSync 模擬 Cloudflare D1 介面，並套用 migrations/0001_init.sql（測冪等執行兩次） */
export function createMockD1() {
  const db = new DatabaseSync(':memory:');
  const migrationSql = fs.readFileSync(path.join(ROOT, 'migrations/0001_init.sql'), 'utf8');
  // 驗證冪等：連續執行兩次不能出錯
  db.exec(migrationSql);
  db.exec(migrationSql);

  function makeStmt(sql, bound = []) {
    return {
      bind(...args) {
        return makeStmt(sql, args);
      },
      async first() {
        const stmt = db.prepare(sql);
        const row = stmt.get(...bound);
        return row === undefined ? null : row;
      },
      async all() {
        const stmt = db.prepare(sql);
        const rows = stmt.all(...bound);
        return { results: rows, success: true };
      },
      async run() {
        const stmt = db.prepare(sql);
        const info = stmt.run(...bound);
        return { success: true, meta: { changes: Number(info.changes || 0), last_row_id: Number(info.lastInsertRowid || 0) } };
      },
      _sql: sql,
      _bound: bound,
    };
  }

  return {
    _raw: db,
    prepare(sql) {
      return makeStmt(sql, []);
    },
    async batch(stmts) {
      const results = [];
      for (const s of stmts) {
        const trimmed = s._sql.trim().toUpperCase();
        if (trimmed.startsWith('SELECT')) {
          results.push(await s.all());
        } else {
          results.push(await s.run());
        }
      }
      return results;
    },
  };
}

/** 呼叫 functions/api.js 的 onRequest */
export async function callApi(onRequest, body, env, opts = {}) {
  const method = opts.method || 'POST';
  const headers = Object.assign({ 'content-type': 'application/json' }, opts.headers || {});
  const init = { method, headers };
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    init.body = JSON.stringify(body || {});
  }
  const request = new Request(opts.url || 'https://line-calendar.pages.dev/api', init);
  const res = await onRequest({ request, env });
  const text = await res.text();
  return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : null };
}
