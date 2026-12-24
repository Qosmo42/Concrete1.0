import { randomUUID } from 'node:crypto';

// 同一连接上做一次可回滚的真实写入。只返回可公开的状态，路径和数据库错误留在服务端。
export function probeDatabase(db) {
  let journalMode = '';
  let readable = false;
  let writable = false;
  try {
    journalMode = String(db.prepare('PRAGMA journal_mode').get().journal_mode).toLowerCase();
    const read = db.prepare('SELECT value FROM meta WHERE key = ?');
    const key = 'health_probe';
    const before = read.get(key)?.value;
    readable = true;
    const marker = randomUUID();
    let matched = false;
    db.exec('SAVEPOINT health_probe');
    try {
      db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, marker);
      matched = read.get(key)?.value === marker;
    } finally {
      db.exec('ROLLBACK TO health_probe; RELEASE health_probe');
    }
    writable = matched && read.get(key)?.value === before;
  } catch {
    // 连接已关闭、只读、锁超时和缺表都会让健康检查失败。
  }
  return { readable, writable, journalMode };
}
