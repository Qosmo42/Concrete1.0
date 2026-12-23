const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');

async function openPort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function start(project, port) {
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: project, env: { ...process.env, PORT: String(port) }, stdio: 'ignore', windowsHide: true,
  });
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`Server exited: ${child.exitCode}`);
    try { await fetch(`http://127.0.0.1:${port}/`); return child; } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('Server did not start');
}

async function request(base, method, url, body, expected) {
  const response = await fetch(base + url, {
    method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : body,
  });
  assert.equal(response.status, expected, `${method} ${url}`);
  if (expected !== 204) assert.match(response.headers.get('content-type'), /application\/json; charset=utf-8/);
  const text = await response.text();
  return { response, json: text ? JSON.parse(text) : null, text };
}

(async () => {
  const root = path.join(__dirname, '..');
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'a1-api-'));
  let child;
  try {
    await fs.cp(path.join(root, 'src'), path.join(temp, 'src'), { recursive: true });
    await fs.cp(path.join(root, 'data'), path.join(temp, 'data'), { recursive: true });
    const port = await openPort();
    const base = `http://127.0.0.1:${port}`;
    child = await start(temp, port);
    let result = await request(base, 'GET', '/', undefined, 200);
    assert.equal(result.json.variant, 0);
    assert.equal(result.json.group, 'SE-2531');
    result = await request(base, 'GET', '/api/tasks', undefined, 200);
    assert.equal(result.json.count, 5);
    result = await request(base, 'GET', '/api/tasks?status=TODO', undefined, 200);
    assert.equal(result.json.count, 2);
    const seedId = result.json.data[0].id;
    result = await request(base, 'GET', `/api/tasks/${seedId}`, undefined, 200);
    assert.equal(result.json.data.id, seedId);
    result = await request(base, 'POST', '/api/tasks', '{bad', 400);
    assert.equal(result.json.error.message, 'Invalid JSON');
    result = await request(base, 'POST', '/api/tasks', '[]', 400);
    result = await request(base, 'POST', '/api/tasks', JSON.stringify({ title: 'x'.repeat(1_000_000), status: 'todo' }), 413);
    assert.equal(result.json.error.message, 'Request body is too large');
    result = await request(base, 'POST', '/api/tasks', JSON.stringify({ status: 'later', dueDate: '2027-02-30' }), 400);
    assert.equal(result.json.error.details.length, 3);
    result = await request(base, 'POST', '/api/tasks', JSON.stringify({ title: 'New task', status: 'todo', id: 'spoofed', createdAt: 'fake', ignored: 1 }), 201);
    assert.match(result.response.headers.get('location'), /^\/api\/tasks\//);
    const id = result.json.data.id;
    assert.notEqual(id, 'spoofed');
    assert.equal(result.json.data.ignored, undefined);
    result = await request(base, 'PATCH', `/api/tasks/${id}`, JSON.stringify({ status: 'done' }), 200);
    assert.equal(result.json.data.title, 'New task');
    assert.equal(result.json.data.status, 'done');
    result = await request(base, 'PUT', `/api/tasks/${id}`, JSON.stringify({ title: 'Replaced', status: 'todo' }), 200);
    assert.equal(result.json.data.title, 'Replaced');
    result = await request(base, 'PUT', '/api/tasks/no-such-id', '{bad', 404);
    result = await request(base, 'OPTIONS', '/api/tasks', undefined, 405);
    assert.equal(result.response.headers.get('allow'), 'GET, POST');
    await request(base, 'GET', '/missing', undefined, 404);
    await request(base, 'GET', '/api/tasks/%E0%A4%A', undefined, 404);
    result = await request(base, 'DELETE', `/api/tasks/${id}`, undefined, 204);
    assert.equal(result.text, '');
    assert.equal(result.response.headers.get('content-type'), null);
    await request(base, 'GET', `/api/tasks/${id}`, undefined, 404);
    child.kill();
    await new Promise(resolve => child.once('exit', resolve));
    child = await start(temp, port);
    result = await request(base, 'GET', '/api/tasks', undefined, 200);
    assert.equal(result.json.count, 5);
    await fs.rm(path.join(temp, 'data', 'tasks.json'));
    result = await request(base, 'GET', '/api/tasks', undefined, 200);
    assert.equal(result.json.count, 0);
    assert.equal((await fs.readFile(path.join(temp, 'data', 'tasks.json'), 'utf8')).trim(), '[]');
    console.log('PASS: info, CRUD, filtering, validation, headers, persistence, missing file, malformed URL, 404/405/413');
  } finally {
    if (child && child.exitCode === null) {
      child.kill();
      await new Promise(resolve => child.once('exit', resolve));
    }
    await fs.rm(temp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
