#!/usr/bin/env bash
# WAL 安全快照。仅在 SQLite 完整性、压缩和上传目录打包都成功后发布文件。
set -euo pipefail
umask 077
DB_PATH="${DB_PATH:-/opt/liuzhou-online/server/data/liuzhou.db}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/liuzhou}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
BACKUP_TIMEOUT_SECONDS="${BACKUP_TIMEOUT_SECONDS:-300}"
if [[ ! -f "$DB_PATH" || ! -s "$DB_PATH" ]]; then
  echo "[backup-db] ERROR database absent or empty: $DB_PATH" >&2
  exit 1
fi
if [[ ! "$RETENTION_DAYS" =~ ^[1-9][0-9]*$ || ! "$BACKUP_TIMEOUT_SECONDS" =~ ^[1-9][0-9]*$ ]]; then
  echo '[backup-db] ERROR invalid retention or timeout' >&2
  exit 1
fi
mkdir -p "$BACKUP_DIR"
WORK="$(mktemp -d "${BACKUP_DIR}/.snapshot.XXXXXXXX")"
trap 'rm -rf -- "$WORK"' EXIT
NAME="liuzhou-$(date -u +%Y%m%d-%H%M%S)-${WORK##*.}"
# macOS 和 Linux 共用同一个超时处理，避免依赖 GNU timeout。子进程不经过 shell 解析路径。
node --input-type=module - "$DB_PATH" "$WORK" "$BACKUP_TIMEOUT_SECONDS" <<'NODE'
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
const [db, work, seconds] = process.argv.slice(2);
const absolute = resolve(db);
const deadline = Date.now() + Number(seconds) * 1000;
function run(command, args) {
  const timeout = deadline - Date.now();
  if (timeout < 1) throw new Error('Backup timed out');
  const result = spawnSync(command, args, {cwd: work, timeout, killSignal:'SIGKILL', encoding:'utf8'});
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(command + ' failed ' + result.stderr.trim());
  return result.stdout.trim();
}
// mode=rw 只允许已有库，关闭后的 WAL 库也能补建共享内存文件。
run('sqlite3', [pathToFileURL(absolute).href+'?mode=rw', '.timeout 10000', ".backup 'snapshot.db'"]);
if (run('sqlite3', ['-readonly', 'file:snapshot.db?immutable=1', 'PRAGMA quick_check']) !== 'ok') throw new Error('SQLite quick_check failed');
run('gzip', ['snapshot.db']);
run('gzip', ['-t', 'snapshot.db.gz']);
const uploads = join(dirname(absolute), 'uploads');
if (existsSync(uploads)) {
  if (resolve(work).startsWith(uploads+'/')) throw new Error('BACKUP_DIR cannot be in uploads');
  run('tar', ['-czf','uploads.tar.gz','-C',dirname(absolute),'uploads']);
  run('gzip', ['-t', 'uploads.tar.gz']);
}
NODE

if [[ -s "$WORK/uploads.tar.gz" ]]; then
  mv "$WORK/uploads.tar.gz" "$BACKUP_DIR/$NAME.uploads.tar.gz"
fi
mv "$WORK/snapshot.db.gz" "$BACKUP_DIR/$NAME.db.gz"
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'liuzhou-*.db.gz' -o -name 'liuzhou-*.uploads.tar.gz' \) -mtime +"$RETENTION_DAYS" -delete
echo "[backup-db] OK $BACKUP_DIR/$NAME.db.gz"
