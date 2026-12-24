import { mkdir, open, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { compileSketch } from '../public/sketch.mjs';
import { stepState } from '../public/pose.mjs';
import { validateModel, validateProjectId } from '../lib/model-validation.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.STRUCTURE_VIEWER_PORT || 4173);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA = path.resolve(process.env.STRUCTURE_VIEWER_DATA_DIR || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'CodexStructureViewer'));

function help() {
  console.log(`结构可视化工作台命令

用法
  node "${path.join(ROOT, 'tools', 'sv.mjs')}" <command> [arguments]

命令
  start                         在后台启动本地工作台
  status                        检查本地服务
  list                          列出模型项目
  preview <id> <file>           校验简图 / V1，按需启动、只新建并返回链接
  preview <id> <file> --update N 仅在当前版本为 N 时更新
  加 --open                     在 preview 后同时调用系统浏览器
  brief <id>                    查看版本、零件 ID 和运动摘要（不展开轮廓）
  check <model.json>            只校验模型格式，不创建项目
  publish <id> <model.json>     创建项目或发布新版本
  open [id]                     在浏览器中打开项目
  context <id>                  输出完整模型和观察状态 JSON
  step <id> <index>             切换并保存讲解步骤，序号从 0 开始
  screenshot <id>               输出该项目最近截图路径
  restore <id> <version>        恢复一个旧模型版本

简图参考 public/examples/quick-linkage.json，完整格式参考 examples/folding-bracket.json。项目 ID 使用小写字母、数字和连字符。`);
}

async function request(endpoint, options = {}) {
  const response = await fetch(`${BASE}${endpoint}`, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) },
  });
  const payload = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload.error?.message || `HTTP ${response.status}`;
    const error = new Error(`${message}${payload.error?.details ? `\n${JSON.stringify(payload.error.details, null, 2)}` : ''}`);
    error.status = response.status;
    error.code = payload.error?.code;
    throw error;
  }
  return payload;
}

async function readProject(id) {
  return request(`/api/projects/${encodeURIComponent(id)}`);
}

async function isReady() {
  let health;
  try { health = await request('/api/health', { signal:AbortSignal.timeout(2000), redirect:'error' }); }
  catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return false;
    throw new Error(`无法确认 ${BASE} 的工作台身份：${error.message}`);
  }
  if (!health.ok || health.port !== PORT || !health.dataDirectory || path.relative(DATA, path.resolve(health.dataDirectory))) {
    throw new Error(`${BASE} 已被其他服务或其他数据目录占用，未写入模型。`);
  }
  return true;
}

async function ensureServer() {
  if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) throw new Error('工作台端口需为 1024–65535 的整数。');
  if (await isReady()) return;
  // No extra shell startup. Keep the same diagnostics as scripts/start.ps1.
  const logs = path.join(DATA, 'logs');
  await mkdir(logs, { recursive:true });
  const handles = [];
  let child;
  try {
    for (const file of ['server.log', 'server-error.log']) handles.push(await open(path.join(logs, file), 'a'));
    child = spawn(process.execPath, [path.join(ROOT, 'server.mjs'), '--port', String(PORT)], {
      cwd:ROOT, detached:true, windowsHide:true, stdio:['ignore', ...handles.map(h => h.fd)],
      env:{ ...process.env, STRUCTURE_VIEWER_DATA_DIR:DATA },
    });
    await new Promise((resolve, reject) => child.once('spawn', resolve).once('error', reject));
    child.unref();
  } finally { await Promise.all(handles.map(h => h.close())); }
  for (let i = 0; i < 60; i++) {
    await delay(i < 5 ? 40 : 150);
    if (await isReady()) return;
    if (child.exitCode !== null && i >= 5) break;
  }
  throw new Error(`本地服务未能在 ${BASE} 启动。请检查 ${path.join(logs, 'server-error.log')}。`);
}

async function openBrowser(id) {
  const url = `${BASE}/p/${id}`;
  const child = spawn('explorer.exe', [url], { detached:true, stdio:'ignore', windowsHide:true });
  await new Promise((resolve, reject) => child.once('spawn', resolve).once('error', reject));
  child.unref();
  console.log(`已请求系统浏览器打开 ${id}：${url}`);
}

async function loadModel(file) {
  const absolute = path.resolve(file);
  const text = (await readFile(absolute, 'utf8')).replace(/^\uFEFF/, '');
  let source;
  try { source = JSON.parse(text); } catch (error) { throw new Error(`模型文件不是有效 JSON：${absolute} · ${error.message}`); }
  const model = compileSketch(source);
  const validation = validateModel(model);
  if (!validation.valid) throw new Error(`模型校验失败：\n${validation.errors.map((item) => `- ${item}`).join('\n')}`);
  for (const warning of validation.warnings) console.log(`提示：${warning}`);
  return model;
}

async function preview(args) {
  const t0 = performance.now();
  const openAfter = args.at(-1) === '--open';
  if (openAfter) args = args.slice(0, -1);
  const [id, file, flag, version] = args;
  const update = flag === '--update' && args.length === 4 && /^[1-9]\d*$/.test(version);
  if (!validateProjectId(id) || !file || (args.length !== 2 && !update)) throw new Error('用法：preview <project-id> <file> [--update 当前版本号] [--open]');
  const model = await loadModel(file);
  const checked = performance.now();
  await ensureServer();
  const ready = performance.now();
  let result;
  try {
    result = update ? await request(`/api/projects/${id}/model?summary=1`, { method:'PUT', body:JSON.stringify({ model, expectedVersion:Number(version) }) })
      : await request('/api/projects?summary=1', { method:'POST', body:JSON.stringify({ id, model }) });
  } catch (error) {
    if (error.code === 'project_exists') throw new Error(`项目 ${id} 已存在，未覆盖。新方案请换 ID；若要续改，先 brief ${id}，再指定 --update 版本号。`);
    throw error;
  }
  // A running V1 server returns the whole model despite ?summary=1. It did
  // not apply the first step on create. Only initialise newly created IDs.
  if (!update && result.state && result.model) {
    const state = stepState(model, 0, result.state);
    if (JSON.stringify(state) !== JSON.stringify(result.state)) {
      try {
        await request(`/api/projects/${id}/state`, { method:'PUT', body:JSON.stringify({ expectedVersion:result.version, state, clientId:`cli-${process.pid}` }) });
      } catch (error) { console.warn(`项目已新建，但首步状态未保存：${error.message}`); }
    }
  }
  const elapsed = (start, end) => `${Math.round(end - start)} ms`;
  const done = performance.now();
  const motions = model.motions || [];
  console.log(`${id} · V${result.version} · ${model.parts.length} 个零件 · ${motions.length} 个滑块${motions.length ? '：' + motions.map(m => m.name || m.id).join('、') : ''}`);
  console.log(`读取/展开/校验 ${elapsed(t0, checked)} · 服务就绪 ${elapsed(checked, ready)} · 发布 ${elapsed(ready, done)} · 命令内部合计 ${elapsed(t0, done)}`);
  console.log(`${BASE}/p/${id}`);
  if (openAfter) await openBrowser(id);
}

async function run(command, args) {
  if (!command || command === 'help' || command === '--help' || command === '-h') { help(); return; }
  if (command === 'preview') return preview(args);
  if (command === 'brief') {
    if (!validateProjectId(args[0])) throw new Error('用法：brief <project-id>');
    await ensureServer();
    const { id, version, model, state } = await readProject(args[0]);
    console.log(JSON.stringify({ id, version, title: model.title, parts: model.parts.map(p => p.id),
      motions: (model.motions || []).map(({ id, name, range }) => ({ id, name, range })),
      step: state.currentStepIndex, selected: state.selectedPartId, motionValues: state.motionValues }));
    return;
  }
  if (command === 'check') {
    if (!args[0]) throw new Error('用法：check <model.json>');
    const model = await loadModel(args[0]);
    console.log(`模型格式通过：${model.title}（${model.parts.length} 个零件）`);
    return;
  }
  if (command === 'start') { await ensureServer(); console.log(`工作台已运行：${BASE}`); return; }
  if (command === 'status') {
    const health = await request('/api/health');
    console.log(`工作台正在运行：${BASE}\n项目数据目录：${health.dataDirectory}`);
    return;
  }
  if (command === 'list') {
    const { projects } = await request('/api/projects');
    if (!projects.length) { console.log('目前没有模型项目。'); return; }
    for (const item of projects) console.log(`${item.id.padEnd(28)} V${item.version}  ${item.title}${item.description ? `\n${''.padEnd(30)}${item.description}` : ''}`);
    return;
  }
  if (command === 'publish') {
    const [id, modelPath] = args;
    if (!id || !modelPath) throw new Error('用法：publish <project-id> <model.json>');
    const model = await loadModel(modelPath);
    try {
      const current = await readProject(id);
      const result = await request(`/api/projects/${encodeURIComponent(id)}/model`, { method: 'PUT', body: JSON.stringify({ expectedVersion: current.version, model }) });
      console.log(`已发布 ${result.title} 的 V${result.version}，项目 ID 为 ${id}`);
    } catch (error) {
      if (error.status !== 404) throw error;
      const result = await request('/api/projects', { method: 'POST', body: JSON.stringify({ id, model }) });
      console.log(`已创建 ${result.title}，项目 ID 为 ${id}`);
    }
    return;
  }
  if (command === 'open') {
    const id = args[0];
    let chosen = id;
    if (!chosen) {
      const { projects } = await request('/api/projects');
      chosen = projects[0]?.id;
      if (!chosen) throw new Error('还没有模型项目。先运行 publish 命令。');
    }
    if (!validateProjectId(chosen)) throw new Error('项目 ID 格式不正确');
    await readProject(chosen);
    await openBrowser(chosen);
    return;
  }
  if (command === 'context') {
    const [id] = args;
    if (!id) throw new Error('用法：context <project-id>');
    const data = await readProject(id);
    console.log(JSON.stringify({ projectId: id, version: data.version, model: data.model, viewerState: data.state }, null, 2));
    return;
  }
  if (command === 'step') {
    const [id, rawIndex] = args;
    const index = Number(rawIndex);
    if (!id || !Number.isInteger(index)) throw new Error('用法：step <project-id> <index>');
    const data = await readProject(id);
    const count = data.model.steps?.length || 0;
    if (index < 0 || index >= count) throw new Error(`讲解步骤序号需在 0 到 ${Math.max(0, count - 1)} 之间，目前共 ${count} 步。`);
    const state = stepState(data.model, index, data.state);
    const saved = await request(`/api/projects/${encodeURIComponent(id)}/state`, { method: 'PUT', body: JSON.stringify({ expectedVersion: data.version, state, clientId: `cli-${process.pid}` }) });
    console.log(`已切换到第 ${index + 1} 步：${data.model.steps[index].title}`);
    return saved;
  }
  if (command === 'screenshot') {
    const [id] = args;
    if (!id) throw new Error('用法：screenshot <project-id>');
    const result = await request(`/api/projects/${encodeURIComponent(id)}/screenshot`);
    console.log(result.available ? result.path : '该项目还没有截图。');
    return;
  }
  if (command === 'restore') {
    const [id, rawVersion] = args;
    const version = Number(rawVersion);
    if (!id || !Number.isInteger(version)) throw new Error('用法：restore <project-id> <version>');
    const current = await readProject(id);
    const restored = await request(`/api/projects/${encodeURIComponent(id)}/restore`, { method: 'POST', body: JSON.stringify({ version, expectedVersion: current.version }) });
    console.log(`已将模型恢复到历史版本 ${version}，当前新版本为 V${restored.version}`);
    return;
  }
  throw new Error(`未知命令“${command}”。运行 help 查看用法。`);
}

run(process.argv[2], process.argv.slice(3)).catch((error) => {
  console.error(`错误：${error.message}`);
  process.exitCode = 1;
});
