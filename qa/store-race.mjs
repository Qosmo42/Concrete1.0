// 存档保存竞态回归（Node 直接跑核心 store，不需要 Electron）：
// 保存进行中又改了一次数据，旧实现会把 dirty 清成 false，最后一笔改动永远不落盘。
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

globalThis.window = { addEventListener() {} };
globalThis.document = { addEventListener() {}, visibilityState: 'visible' };

const root = path.resolve(process.cwd(), 'app/core/store.js');
const { createStore } = await import(pathToFileURL(root).href);

const saves = [];
const storage = {
  kind: 'qa-memory',
  load: async () => ({ text: null }),
  save: async (payload) => {
    saves.push(JSON.parse(payload));
    await sleep(600);
    return { ok: true };
  },
};

const store = createStore({ bus: { emit() {} }, storage });
await store.load();

store.commit('qa:first', (d) => { d.tasks.push({ id: 'a', title: 'A' }); });
store.flush();                 // 第一笔保存开始（600ms）
await sleep(30);
store.commit('qa:second', (d) => { d.tasks.push({ id: 'b', title: 'B' }); });
await sleep(620);              // 500ms 去抖定时器在保存途中触发，旧实现会在这里丢掉重试
await sleep(700);              // 给补存留出时间

const last = saves[saves.length - 1] || { tasks: [] };
console.log(JSON.stringify({
  saves: saves.length,
  lastTasks: last.tasks.map(t => t.id),
  dirty: store.meta().dirty,
}));

if (!(saves.length >= 2 && last.tasks.some(t => t.id === 'b') && store.meta().dirty === false)) {
  process.exitCode = 1;
}
