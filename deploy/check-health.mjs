// 仅检查 stdin 中的响应，不读取运维配置或连接线上服务。
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

export function checkHealth(result, target) {
  assert.ok(target && typeof target === 'string', '缺少目标版本');
  assert.equal(result.ok, true, '服务未就绪');
  assert.equal(result.buildVersion, target, '服务和待发布版本不一致');
  assert.equal(result.db?.journalMode, 'wal', 'SQLite WAL 未就绪');
  assert.equal(result.db?.readable, true, 'SQLite 不可读');
  assert.equal(result.db?.writable, true, 'SQLite 不可写');
  for (const key of ['onlineCount', 'connectedSockets', 'aoiCells', 'dirtySavesPending', 'bufferedBytes']) {
    assert.ok(Number.isSafeInteger(result[key]) && result[key] >= 0, '无效的服务指标 ' + key);
  }
  assert.ok(result.onlineCount <= result.connectedSockets, '在线人数超过连接数');
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkHealth(JSON.parse(readFileSync(0, 'utf8')), process.argv[2]);
  console.log('[health] OK', process.argv[2]);
}
