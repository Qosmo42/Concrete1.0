#!/usr/bin/env node
import { POOL_HALLS } from '../src/map/billiards/PoolPlan.js';
import { spawn } from 'node:child_process';
import { isIslandHost, previewUrl, startIslandHost } from './lib/islandHost.mjs';

const port = Number(process.env.ISLAND_PORT || 4327);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error('ISLAND_PORT 需要是 1024 到 65535 的端口');
const origin = 'http://127.0.0.1:' + port;
const entry = process.argv.find((arg) => arg.startsWith('--start='))?.slice(8) || 'club';
const server = (await isIslandHost(origin)) ? null : await startIslandHost(port);
console.log('萝卜洲地图试玩 · 独立本机存档');
for (const [label, key] of [
  ['紫荆舞池', 'club'],
  ['霓虹环廊', 'neon'],
  ['西梯望后台', 'west'],
  ['沿江后台', 'quay'],
  ['东岸卡座', 'east'],
  ['江畔秋千', 'swing'],
  ['北岬灯塔', 'beacon'],
  ['紫荆热气球', 'balloon'],
  ['水滑道', 'slide'],
  ['跳台', 'jump'],
  ['夜航里', 'street'],
  ['听骰亭', 'dice'],
  ['八号球房', 'pool'],
  ...POOL_HALLS.map(h => [h.road + ' · ' + h.name, h.id]),
  ['临江卡座', 'lounge'],
  ['双人躺椅', 'sunbed'],
  ['六间水屋', 'villas'],
  ['码头', 'pier'],
]) {
  console.log(label, previewUrl(origin, key));
}
if (process.argv.includes('--open') && process.platform === 'darwin') {
  spawn('/usr/bin/open', [previewUrl(origin, entry)], { stdio: 'ignore' }).unref();
}
if (server) {
  console.log('本窗口运行期间可随时刷新。按 Ctrl+C 结束试玩并清理临时存档。');
  const stop = new Promise((resolve) => {
    process.once('SIGHUP', resolve);
    process.once('SIGTERM', resolve);
    process.once('SIGINT', resolve);
  });
  await Promise.race([server.exited, stop]);
  await server.close();
} else console.log('试玩已在运行。');
