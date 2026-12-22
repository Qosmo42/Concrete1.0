// 手动重置数据库：删除数据库文件后重新建表并写入演示数据
import fs from 'node:fs';
import { config } from '../config.js';
import { initDbAndSeed } from './index.js';

for (const suffix of ['', '-wal', '-shm']) {
  fs.rmSync(config.dbFile + suffix, { force: true });
}
const db = initDbAndSeed(config.dbFile);
const { n } = db.prepare('SELECT COUNT(*) AS n FROM transactions').get();
console.log(`数据库已重置：${config.dbFile}，演示流水 ${n} 条`);
db.close();
