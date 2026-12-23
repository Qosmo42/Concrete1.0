/* 单元测试环境：用 vm 加载 IIFE 脚本，注入最小浏览器全局。
 * 不引入任何依赖，直接 `node --test tests/` 即可运行。 */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function memoryStorage() {
  const map = new Map();
  const api = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    /* 与真实 localStorage 对齐：key(i) + length，供遍历类代码（如会话槽位迁移）使用 */
    key: (i) => {
      const ks = [...map.keys()];
      return i >= 0 && i < ks.length ? ks[i] : null;
    }
  };
  Object.defineProperty(api, 'length', { get: () => map.size });
  return api;
}

function fakeEl() {
  const el = {
    innerHTML: '', textContent: '', value: '', disabled: false,
    style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, remove() {}, focus() {}, click() {}, scrollIntoView() {},
    querySelector() { return fakeEl(); }, querySelectorAll() { return []; }
  };
  return el;
}

export function loadIife(rel, inject = {}) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.console = console;
  sandbox.setTimeout = setTimeout;
  sandbox.clearTimeout = clearTimeout;
  /* 只用 setTimeout 等异步；setInterval 给空壳，否则 60s 心跳会把测试进程挂住 */
  sandbox.setInterval = () => 0;
  sandbox.clearInterval = () => {};
  sandbox.Promise = Promise;
  sandbox.Date = Date;
  sandbox.Math = Math;
  sandbox.JSON = JSON;
  sandbox.Array = Array;
  sandbox.Object = Object;
  sandbox.localStorage = memoryStorage();
  sandbox.sessionStorage = memoryStorage();
  sandbox.document = {
    body: fakeEl(),
    createElement: () => fakeEl(),
    querySelector: () => fakeEl(),
    querySelectorAll: () => [],
    getElementById: () => fakeEl()
  };
  sandbox.addEventListener = () => {};
  sandbox.removeEventListener = () => {};
  sandbox.postMessage = () => {};
  Object.assign(sandbox, inject);
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: rel });
  return sandbox;
}

export { fakeEl, ROOT };

/* 加载 ES module 源文件：extension/*.js 依赖浏览器宿主，走 data: URL 原生导入，
 * 不落临时文件、不改写源码，导出与真实模块一致。 */
export async function importEsm(rel) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  return import('data:text/javascript;charset=utf-8,' + encodeURIComponent(code));
}
