import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let port;
let base;
let dataDirectory;
let serverProcess;
let serverOutput = '';
let sample;

async function freePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port: chosen } = probe.address();
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  return chosen;
}

async function api(endpoint, options) {
  const response = await fetch(`${base}${endpoint}`, options);
  const payload = response.status === 204 ? {} : await response.json().catch(() => ({}));
  return { response, payload };
}

before(async () => {
  port = await freePort();
  base = `http://127.0.0.1:${port}`;
  dataDirectory = await mkdtemp(path.join(os.tmpdir(), 'codex-structure-viewer-test-'));
  sample = JSON.parse((await readFile(path.join(ROOT, 'examples', 'folding-bracket.json'), 'utf8')).replace(/^\uFEFF/, ''));
  serverProcess = spawn(process.execPath, [path.join(ROOT, 'server.mjs'), '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, STRUCTURE_VIEWER_DATA_DIR: dataDirectory },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProcess.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
  serverProcess.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (serverProcess.exitCode !== null) break;
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) { ready = true; break; }
    } catch { /* The server is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, `Server did not start. Output was:\n${serverOutput}`);
});

after(async () => {
  if (serverProcess && serverProcess.exitCode === null) {
    serverProcess.kill('SIGTERM');
    await new Promise((resolve) => {
      const timeout = setTimeout(resolve, 2500);
      serverProcess.once('exit', () => { clearTimeout(timeout); resolve(); });
    });
  }
  if (dataDirectory) await rm(dataDirectory, { recursive: true, force: true });
});

test('serves the workbench, local assets, and seeded example project', async () => {
  const home = await fetch(base);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  const page = await home.text();
  assert.match(page, /结构可视化工作台/);
  const app = await fetch(`${base}/app.js`);
  assert.equal(app.status, 200);
  assert.match(await app.text(), /OrbitControls/);
  const threeModule = await fetch(`${base}/vendor/three/three.module.js`);
  assert.equal(threeModule.status, 200);
  const threeModuleSource = await threeModule.text();
  assert.match(threeModuleSource, /from ['"]\.\/three\.core\.js['"]/);
  const threeCore = await fetch(`${base}/vendor/three/three.core.js`);
  assert.equal(threeCore.status, 200);
  assert.match(threeCore.headers.get('content-type'), /javascript/);
  assert.match(await threeCore.text(), /Three\.js Authors/);
  const orbitControls = await fetch(`${base}/vendor/three/OrbitControls.js`);
  assert.equal(orbitControls.status, 200);

  const modelResponse = await api('/api/projects/folding-bracket');
  assert.equal(modelResponse.response.status, 200);
  assert.equal(modelResponse.payload.model.motions[0].partIds.length, 2);
  const head = await fetch(base, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('keeps project data separate and rejects stale model versions', async () => {
  const first = structuredClone(sample);
  first.title = '测试项目 A';
  const created = await api('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'test-project-a', model: first }) });
  assert.equal(created.response.status, 201);
  assert.equal(created.payload.version, 1);

  const second = structuredClone(sample);
  second.title = '测试项目 B';
  const createdSecond = await api('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'test-project-b', model: second }) });
  assert.equal(createdSecond.response.status, 201);

  const state = { ...created.payload.state, currentStepIndex: 2, selectedPartId: 'hinge-pin' };
  const saved = await api('/api/projects/test-project-a/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion: 1, state, clientId: 'test-client' }) });
  assert.equal(saved.response.status, 200);
  const a = await api('/api/projects/test-project-a');
  const b = await api('/api/projects/test-project-b');
  assert.equal(a.payload.state.currentStepIndex, 2);
  assert.equal(b.payload.state.currentStepIndex, 0);

  const updatedModel = structuredClone(first);
  updatedModel.title = '测试项目 A 新版本';
  const [publishOne, publishTwo] = await Promise.all([
    api('/api/projects/test-project-a/model', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion: 1, model: updatedModel }) }),
    api('/api/projects/test-project-a/model', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion: 1, model: updatedModel }) }),
  ]);
  assert.deepEqual([publishOne.response.status, publishTwo.response.status].sort(), [200, 409]);
  const current = await api('/api/projects/test-project-a');
  assert.equal(current.payload.version, 2);
  assert.equal(current.payload.model.title, '测试项目 A 新版本');
  assert.equal(current.payload.state.selectedPartId, 'hinge-pin');
  assert.equal(current.payload.state.motionValues.folding, 0);
  assert.equal((await api('/api/projects/test-project-b')).payload.version, 1);
});

test('publishes state events and restores an earlier model without deadlocking', async () => {
  const eventsResponse = await fetch(`${base}/api/projects/test-project-a/events`);
  assert.equal(eventsResponse.status, 200);
  const reader = eventsResponse.body.getReader();
  const decoder = new TextDecoder();
  await reader.read();
  const saved = await api('/api/projects/test-project-a/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion: 2, clientId: 'event-test', state: { currentStepIndex: 1 } }) });
  assert.equal(saved.response.status, 200);
  let streamText = '';
  const deadline = Date.now() + 1500;
  while (!streamText.includes('event: state') && Date.now() < deadline) {
    const chunk = await Promise.race([
      reader.read(),
      new Promise((resolve) => setTimeout(() => resolve({ timeout: true }), 400)),
    ]);
    if (chunk.timeout) continue;
    if (chunk.done) break;
    streamText += decoder.decode(chunk.value, { stream: true });
  }
  await reader.cancel();
  assert.match(streamText, /event: state/);
  assert.match(streamText, /event-test/);

  const restoreResponse = await Promise.race([
    api('/api/projects/test-project-a/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: 1, expectedVersion: 2 }) }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Restore request timed out')), 2000)),
  ]);
  assert.equal(restoreResponse.response.status, 200);
  assert.equal(restoreResponse.payload.version, 3);
  assert.equal(restoreResponse.payload.model.title, '测试项目 A');
});

test('validates local model files without publishing them', async () => {
  const validPath = path.join(dataDirectory, 'cli-valid-model.json');
  await writeFile(validPath, JSON.stringify(sample), 'utf8');
  const valid = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'sv.mjs'), 'check', validPath], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(valid.stdout, /模型格式通过/);

  const invalidPath = path.join(dataDirectory, 'cli-invalid-model.json');
  await writeFile(invalidPath, JSON.stringify({ ...sample, units: 'in' }), 'utf8');
  const invalid = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'sv.mjs'), 'check', invalidPath], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /units must be "mm"/);
});

test('rejects malformed models and invalid project IDs', async () => {
  const invalid = structuredClone(sample);
  invalid.parts[0].geometry.dimensions.x = -5;
  const modelResult = await api('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'bad-model', model: invalid }) });
  assert.equal(modelResult.response.status, 422);
  const idResult = await api('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '../bad', model: sample }) });
  assert.equal(idResult.response.status, 400);
});

function cli(args, env = {}) {
  return spawnSync(process.execPath, [path.join(ROOT,'tools','sv.mjs'), ...args], {
    cwd:dataDirectory, encoding:'utf8', timeout:10000, windowsHide:true,
    env:{...process.env, STRUCTURE_VIEWER_DATA_DIR:dataDirectory, STRUCTURE_VIEWER_PORT:String(port), ...env},
  });
}

test('preview and brief work across workspaces, reject a wrong data directory, existing IDs and stale versions', async () => {
  const file=path.join(ROOT,'public','examples','quick-linkage.json');
  const args=['preview','test-machine',file];
  const mismatch=cli(args,{STRUCTURE_VIEWER_DATA_DIR:path.join(dataDirectory,'other')});
  assert.equal(mismatch.status,1); assert.match(mismatch.stderr,/数据目录/);
  const first=cli(args);
  assert.equal(first.status,0,first.stderr); assert.match(first.stdout,/V1 · 16 个零件 · 4 个滑块/);
  assert.ok(first.stdout.includes(`${base}/p/test-machine`));
  const brief=cli(['brief','test-machine']);
  assert.equal(brief.status,0,brief.stderr);
  assert.equal(JSON.parse(brief.stdout).motions.length,4);
  assert.ok(!brief.stdout.includes('outline'));
  assert.match(cli(args).stderr,/未覆盖/);
  const next=cli([...args,'--update','1']);
  assert.equal(next.status,0,next.stderr); assert.match(next.stdout,/V2/);
  const stale=cli([...args,'--update','1']);
  assert.equal(stale.status,1); assert.match(stale.stderr,/currentVersion/);
  assert.equal((await api('/api/projects/test-machine')).payload.version,2);
  const step=cli(['step','test-machine','1']);
  assert.equal(step.status,0,step.stderr);
  const state=(await api('/api/projects/test-machine/state')).payload.state;
  assert.deepEqual(state.motionValues,{yaw:0,feed:0,lift:45,tilt:0});
  assert.ok(state.hiddenPartIds.includes('deck') && state.hiddenPartIds.includes('rail-2'));
  assert.equal(state.camera,null);
});

test('creation is atomic and respects the first step; updates preserve valid state and clamp narrowed ranges', async () => {
  const model = structuredClone(sample);
  model.steps = [model.steps[3]];
  model.steps[0].hide=['left-support'];
  const post=()=>api('/api/projects',{method:'POST',body:JSON.stringify({id:'one-owner',model})});
  const pair=await Promise.all([post(),post()]);
  assert.deepEqual(pair.map(r=>r.response.status).sort(),[201,409]);
  const state=pair.find(r=>r.response.status===201).payload.state;
  assert.deepEqual(state.motionValues,{folding:72});
  assert.deepEqual(state.hiddenPartIds,['left-support']);
  assert.equal(state.camera.zoom,1);
  model.steps[0].motion.value=20;
  model.motions[0].range=[0,40];
  const update=await api('/api/projects/one-owner/model',{method:'PUT',body:JSON.stringify({expectedVersion:1,model})});
  assert.deepEqual(update.payload.state.motionValues,{folding:40});
});

test('invalid linkage is rejected through the server as well as through the CLI',async()=>{
  const { compileSketch } = await import('../public/sketch.mjs');
  const example=JSON.parse(await readFile(path.join(ROOT,'public','examples','quick-fourbar.json'),'utf8'));
  example.motions[0].range=[0,360];
  const file=path.join(dataDirectory,'bad-fourbar.json');
  await writeFile(file,JSON.stringify(example),'utf8');
  assert.match(cli(['preview','bad-link',file]).stderr,/闭合/);
  const bad=await api('/api/projects',{method:'POST',body:JSON.stringify({id:'bad-link',model:compileSketch(example)})});
  assert.equal(bad.response.status,422);
  assert.equal((await api('/api/projects/bad-link')).response.status,404);
});

test('built-in demos load as read-only sketches without accessing any single project', async () => {
  const { demos, loadDemo } = await import('../public/demos.mjs');
  const { validateModel } = await import('../lib/model-validation.mjs');
  const list = (await api('/api/projects')).payload;
  assert.equal(demos.length,3);
  const read = async url => {
    assert.match(url, /^\/examples\/quick-[a-z]+\.json$/);
    const { response, payload } = await api(url);
    assert.equal(response.status, 200);
    return payload;
  };
  for (const { id } of demos) {
    const result = await loadDemo(id, read);
    assert.equal(result.demo,true);
    assert.equal(result.id,id);
    assert.deepEqual(validateModel(result.model).errors,[]);
    assert.equal((await fetch(`${base}/?demo=${id.slice(5)}`)).status,200);
    assert.equal((await api(`/examples/${id.slice(5)}.json`,{method:'PUT',body:'{}'})).response.status,405);
  }
  await assert.rejects(loadDemo('demo/missing',read), /未找到/);
  assert.deepEqual((await api('/api/projects')).payload.projects,list.projects);
});

test('preview can apply the first step on a still-running V1 service, without resetting an existing project', async () => {
  const { createServer: httpServer } = await import('node:http');
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const source = JSON.parse(await readFile(path.join(ROOT,'public','examples','quick-linkage.json'),'utf8'));
  source.steps = [source.steps[1]];
  const file = path.join(dataDirectory,'legacy-client.json');
  await writeFile(file,JSON.stringify(source),'utf8');
  const saved = [];
  const legacy = httpServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/health') {
      res.end(JSON.stringify({ ok:true, port:legacy.address().port, version:1, dataDirectory }));
      return;
    }
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = JSON.parse(text);
    if (req.url === '/api/projects/legacy/state') {
      saved.push(body);
      res.end(JSON.stringify({state:body.state}));
    } else if (req.url === '/api/projects?summary=1' || req.url === '/api/projects/legacy/model?summary=1') {
      const state = { currentStepIndex:0, hiddenPartIds:[], transparentPartIds:[], motionValues:{yaw:0,feed:0,lift:60,tilt:0},camera:null };
      res.end(JSON.stringify({ id:'legacy', version:req.method === 'POST' ? 1 : 2, model:body.model, state }));
    } else { res.writeHead(404); res.end('{}'); }
  });
  await new Promise((resolve,reject)=>legacy.once('error',reject).listen(0,'127.0.0.1',resolve));
  try {
    const run = (...args) => promisify(execFile)(process.execPath,[path.join(ROOT,'tools','sv.mjs'),'preview','legacy',file,...args],{
      cwd:dataDirectory, timeout:10000, windowsHide:true,
      env:{ ...process.env, STRUCTURE_VIEWER_PORT:String(legacy.address().port), STRUCTURE_VIEWER_DATA_DIR:dataDirectory },
    });
    await run();
    assert.equal(saved.length,1);
    assert.equal(saved[0].expectedVersion,1);
    assert.equal(saved[0].state.motionValues.lift,45);
    assert.ok(saved[0].state.hiddenPartIds.includes('deck'));
    await run('--update','1');
    assert.equal(saved.length,1);
  } finally { await new Promise(resolve=>legacy.close(resolve)); }
});
