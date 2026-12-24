import http from 'node:http';
import { poseFor, stepState } from './public/pose.mjs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { validateModel, validateProjectId } from './lib/model-validation.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT_ARG = process.argv.findIndex((arg) => arg === '--port');
const PORT = Number(PORT_ARG >= 0 ? process.argv[PORT_ARG + 1] : process.env.STRUCTURE_VIEWER_PORT || 4173);
const APP_DATA = process.env.STRUCTURE_VIEWER_DATA_DIR || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'CodexStructureViewer');
const PROJECTS_ROOT = path.join(APP_DATA, 'projects');
const WEB_ROOT = path.join(ROOT, 'public');
const MAX_BODY_BYTES = 12 * 1024 * 1024;
const clients = new Map();
const projectLocks = new Map();

class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function projectPath(id) {
  if (!validateProjectId(id)) throw new HttpError(400, 'invalid_project_id', 'Project IDs must use lowercase letters, digits, and hyphens.');
  return path.join(PROJECTS_ROOT, id);
}

function parseJson(text) {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON.');
  }
}

async function readJson(filePath) {
  return JSON.parse((await readFile(filePath, 'utf8')).replace(/^\uFEFF/, ''));
}

async function writeJsonAtomic(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(tempPath, filePath);
}

async function withProjectLock(id, operation) {
  const previous = projectLocks.get(id) || Promise.resolve();
  let unlock;
  const gate = new Promise((resolve) => { unlock = resolve; });
  const queued = previous.then(() => gate);
  projectLocks.set(id, queued);
  await previous;
  try {
    return await operation();
  } finally {
    unlock();
    if (projectLocks.get(id) === queued) projectLocks.delete(id);
  }
}

async function readProject(id) {
  const directory = projectPath(id);
  try {
    const [meta, model] = await Promise.all([
      readJson(path.join(directory, 'project.json')),
      readJson(path.join(directory, 'model.json')),
    ]);
    return { ...meta, model };
  } catch (error) {
    if (error?.code === 'ENOENT') throw new HttpError(404, 'project_not_found', `Project "${id}" was not found.`);
    throw error;
  }
}

function initialState(version, model) {
  return stepState(model, 0, { modelVersion: version, selectedPartId: null, updatedAt: new Date().toISOString() });
}

async function createProject(id, model) {
  const validation = validateModel(model);
  if (!validation.valid) throw new HttpError(422, 'model_invalid', 'Model validation failed.', validation.errors);
  const directory = projectPath(id);
  try {
    await stat(directory);
    throw new HttpError(409, 'project_exists', `Project "${id}" already exists.`);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error?.code !== 'ENOENT') throw error;
  }
  const now = new Date().toISOString();
  const meta = { id, title: model.title.trim(), description: model.description || '', version: 1, createdAt: now, updatedAt: now };
  await mkdir(path.join(directory, 'versions'), { recursive: true });
  await writeJsonAtomic(path.join(directory, 'model.json'), model);
  await writeJsonAtomic(path.join(directory, 'state.json'), initialState(1, model));
  await writeJsonAtomic(path.join(directory, 'project.json'), meta);
  return { ...meta, model, state: await readJson(path.join(directory, 'state.json')) };
}

async function saveVersionSnapshot(id, version, model) {
  const versionsDirectory = path.join(projectPath(id), 'versions');
  await mkdir(versionsDirectory, { recursive: true });
  const name = `version-${String(version).padStart(6, '0')}.json`;
  await writeJsonAtomic(path.join(versionsDirectory, name), model);
  const entries = (await readdir(versionsDirectory)).filter((entry) => /^version-\d{6}\.json$/.test(entry)).sort();
  for (const obsolete of entries.slice(0, Math.max(0, entries.length - 20))) await rm(path.join(versionsDirectory, obsolete), { force: true });
}

async function publishModel(id, model, expectedVersion) {
  const validation = validateModel(model);
  if (!validation.valid) throw new HttpError(422, 'model_invalid', 'Model validation failed.', validation.errors);
  return withProjectLock(id, async () => {
    const current = await readProject(id);
    if (!Number.isInteger(expectedVersion)) throw new HttpError(428, 'expected_version_required', 'Provide the current expectedVersion before publishing to an existing project.');
    if (current.version !== expectedVersion) {
      throw new HttpError(409, 'version_conflict', 'This project changed after it was read. Read the current model and state before publishing again.', { currentVersion: current.version, expectedVersion });
    }
    await saveVersionSnapshot(id, current.version, current.model);
    const nextVersion = current.version + 1;
    const now = new Date().toISOString();
    const nextMeta = { ...current, model: undefined, title: model.title.trim(), description: model.description || '', version: nextVersion, updatedAt: now };
    delete nextMeta.model;
    const oldState = await readJson(path.join(projectPath(id), 'state.json')).catch(() => initialState(current.version, current.model));
    const partIds = new Set(model.parts.map((part) => part.id));
    const stepCount = (model.steps || []).length;
    const nextState = {
      ...oldState,
      modelVersion: nextVersion,
      currentStepIndex: stepCount ? Math.min(oldState.currentStepIndex || 0, stepCount - 1) : 0,
      selectedPartId: partIds.has(oldState.selectedPartId) ? oldState.selectedPartId : null,
      hiddenPartIds: (oldState.hiddenPartIds || []).filter((idValue) => partIds.has(idValue)),
      transparentPartIds: (oldState.transparentPartIds || []).filter((idValue) => partIds.has(idValue)),
      motionValues: poseFor(model, oldState.motionValues),
      updatedAt: now,
    };
    await writeJsonAtomic(path.join(projectPath(id), 'model.json'), model);
    await writeJsonAtomic(path.join(projectPath(id), 'project.json'), nextMeta);
    await writeJsonAtomic(path.join(projectPath(id), 'state.json'), nextState);
    const result = { ...nextMeta, model, state: nextState };
    publishEvent(id, 'model', { id, version: nextVersion, title: model.title });
    return result;
  });
}

async function restoreModel(id, version, expectedVersion) {
  if (!Number.isInteger(expectedVersion)) throw new HttpError(428, 'expected_version_required', 'Provide the current expectedVersion before restoring a version.');
  if (!Number.isInteger(version) || version < 1) throw new HttpError(400, 'invalid_version', 'Version must be a positive integer.');
  const filePath = path.join(projectPath(id), 'versions', `version-${String(version).padStart(6, '0')}.json`);
  let model;
  try { model = await readJson(filePath); } catch (error) {
    if (error?.code === 'ENOENT') throw new HttpError(404, 'version_not_found', `Version ${version} is not available in the local history.`);
    throw error;
  }
  return publishModel(id, model, expectedVersion);
}

function publishEvent(id, name, data) {
  for (const response of clients.get(id) || []) response.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function readBody(request) {
  const declaredLength = Number(request.headers['content-length'] || 0);
  if (declaredLength > MAX_BODY_BYTES) throw new HttpError(413, 'body_too_large', 'Request body exceeds the local limit.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'body_too_large', 'Request body exceeds the local limit.');
    chunks.push(chunk);
  }
  return parseJson(Buffer.concat(chunks).toString('utf8'));
}

function assertLocalOrigin(request) {
  const host = request.headers.host;
  const allowedHosts = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
  if (host && !allowedHosts.has(host.toLowerCase())) throw new HttpError(403, 'host_rejected', 'The local service accepts loopback hosts only.');
  const origin = request.headers.origin;
  if (origin) {
    let parsed;
    try { parsed = new URL(origin); } catch { throw new HttpError(403, 'origin_rejected', 'Origin is not allowed.'); }
    if (parsed.protocol !== 'http:' || !allowedHosts.has(parsed.host.toLowerCase())) throw new HttpError(403, 'origin_rejected', 'Only this local viewer origin may change project data.');
  }
}

function sendJson(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(body);
}

function safeState(input, model, version) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new HttpError(400, 'invalid_state', 'View state must be a JSON object.');
  const partIds = new Set(model.parts.map((part) => part.id));
  const cleanIds = (value) => Array.isArray(value) ? [...new Set(value.filter((item) => typeof item === 'string' && partIds.has(item)))].slice(0, 250) : [];
  const motionValues = poseFor(model, input.motionValues);
  let camera = null;
  if (input.camera && typeof input.camera === 'object' && Number.isFinite(input.camera.zoom) && input.camera.zoom > 0) {
    const { position, target } = input.camera;
    const validPoint = (point) => point && ['x', 'y', 'z'].every((key) => Number.isFinite(point[key]) && Math.abs(point[key]) <= 1e8);
    if (validPoint(position) && validPoint(target)) camera = { position, target, zoom: Math.min(50, Math.max(0.01, input.camera.zoom)) };
  }
  const stepCount = (model.steps || []).length;
  return {
    modelVersion: version,
    currentStepIndex: Number.isInteger(input.currentStepIndex) && stepCount ? Math.min(stepCount - 1, Math.max(0, input.currentStepIndex)) : 0,
    selectedPartId: partIds.has(input.selectedPartId) ? input.selectedPartId : null,
    camera,
    hiddenPartIds: cleanIds(input.hiddenPartIds),
    transparentPartIds: cleanIds(input.transparentPartIds),
    motionValues,
    updatedAt: new Date().toISOString(),
  };
}

function contentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png' })[extension] || 'application/octet-stream';
}

async function serveStatic(request, response, pathname) {
  const relative = pathname === '/' || /^\/(?:p|demo)\/[a-z0-9-]+\/?$/.test(pathname) ? 'index.html' : decodeURIComponent(pathname.replace(/^\//, ''));
  const absolute = path.resolve(WEB_ROOT, relative);
  if (absolute !== WEB_ROOT && !absolute.startsWith(`${WEB_ROOT}${path.sep}`)) throw new HttpError(403, 'path_rejected', 'Requested path is outside the viewer.');
  let bytes;
  try { bytes = await readFile(absolute); } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'EISDIR') throw new HttpError(404, 'file_not_found', 'Requested local asset was not found.');
    throw error;
  }
  response.writeHead(200, {
    'Content-Type': contentType(absolute),
    'Content-Length': bytes.length,
    'Cache-Control': relative.startsWith('vendor/') ? 'public, max-age=86400' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  });
  response.end(request.method === 'HEAD' ? undefined : bytes);
}

// Cache descriptions for legacy projects without rewriting their metadata.
const legacyDescriptions = new Map();
async function handleApi(request, response, url) {
  const summary = (data) => url.searchParams.get('summary') === '1' ? { id:data.id, title:data.title, version:data.version } : data;
  const { pathname } = url;
  if (pathname === '/api/health' && request.method === 'GET') {
    sendJson(response, 200, { ok: true, version: 1, port: PORT, dataDirectory: APP_DATA });
    return;
  }
  if (pathname === '/api/projects' && request.method === 'GET') {
    const entries = await readdir(PROJECTS_ROOT, { withFileTypes: true }).catch(() => []);
    const projects = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !validateProjectId(entry.name)) continue;
      try {
        const meta = await readJson(path.join(projectPath(entry.name), 'project.json'));
        if (meta.id !== entry.name) continue;
        if (meta.description === undefined) {
          const key = `${meta.id}:${meta.version}`;
          if (!legacyDescriptions.has(key)) legacyDescriptions.set(key, (await readJson(path.join(projectPath(entry.name), 'model.json'))).description || '');
          meta.description = legacyDescriptions.get(key);
        }
        projects.push({ id: meta.id, title: meta.title, version: meta.version, updatedAt: meta.updatedAt, description: meta.description });
      } catch { /* Ignore an incomplete project directory while listing. */ }
    }
    projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    sendJson(response, 200, { projects });
    return;
  }

  const createMatch = pathname === '/api/projects' && request.method === 'POST';
  if (createMatch) {
    assertLocalOrigin(request);
    const body = await readBody(request);
    projectPath(body.id);
    const result = await withProjectLock(body.id, () => createProject(body.id, body.model));
    publishEvent(result.id, 'model', { id: result.id, version: result.version, title: result.title });
    sendJson(response, 201, summary(result));
    return;
  }

  const match = pathname.match(/^\/api\/projects\/([a-z0-9-]+)(?:\/(state|model|restore|screenshot|events))?$/);
  if (!match) throw new HttpError(404, 'route_not_found', 'API route was not found.');
  const id = match[1];
  const resource = match[2] || '';
  projectPath(id);

  if (resource === 'events' && request.method === 'GET') {
    assertLocalOrigin(request);
    response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    response.write(': connected\n\n');
    if (!clients.has(id)) clients.set(id, new Set());
    clients.get(id).add(response);
    const keepAlive = setInterval(() => response.write(': ping\n\n'), 20000);
    request.on('close', () => {
      clearInterval(keepAlive);
      clients.get(id)?.delete(response);
      if (!clients.get(id)?.size) clients.delete(id);
    });
    return;
  }

  if (!resource && request.method === 'GET') {
    const project = await readProject(id);
    const state = await readJson(path.join(projectPath(id), 'state.json')).catch(() => initialState(project.version, project.model));
    sendJson(response, 200, { ...project, state });
    return;
  }
  if (resource === 'state' && request.method === 'GET') {
    const project = await readProject(id);
    const state = await readJson(path.join(projectPath(id), 'state.json')).catch(() => initialState(project.version, project.model));
    sendJson(response, 200, { state });
    return;
  }
  if (resource === 'state' && request.method === 'PUT') {
    assertLocalOrigin(request);
    const body = await readBody(request);
    if (!Number.isInteger(body.expectedVersion)) throw new HttpError(428, 'expected_version_required', 'Provide the current expectedVersion when saving view state.');
    const result = await withProjectLock(id, async () => {
      const project = await readProject(id);
      if (project.version !== body.expectedVersion) throw new HttpError(409, 'version_conflict', 'The project changed after this view was opened.', { currentVersion: project.version, expectedVersion: body.expectedVersion });
      const state = safeState(body.state, project.model, project.version);
      await writeJsonAtomic(path.join(projectPath(id), 'state.json'), state);
      publishEvent(id, 'state', { id, version: project.version, state, clientId: typeof body.clientId === 'string' ? body.clientId.slice(0, 80) : null });
      return state;
    });
    sendJson(response, 200, { ok: true, state: result });
    return;
  }
  if (resource === 'model' && request.method === 'PUT') {
    assertLocalOrigin(request);
    const body = await readBody(request);
    sendJson(response, 200, summary(await publishModel(id, body.model, body.expectedVersion)));
    return;
  }
  if (resource === 'restore' && request.method === 'POST') {
    assertLocalOrigin(request);
    const body = await readBody(request);
    sendJson(response, 200, await restoreModel(id, body.version, body.expectedVersion));
    return;
  }
  if (resource === 'screenshot' && request.method === 'GET') {
    const directory = path.join(projectPath(id), 'screenshots');
    const files = (await readdir(directory).catch(() => [])).filter((name) => /^screenshot-\d{8}-\d{6}-[a-z0-9]+\.png$/i.test(name)).sort();
    sendJson(response, 200, { path: files.length ? path.join(directory, files.at(-1)) : null, available: files.length > 0 });
    return;
  }
  if (resource === 'screenshot' && request.method === 'POST') {
    assertLocalOrigin(request);
    const body = await readBody(request);
    if (typeof body.dataUrl !== 'string' || !body.dataUrl.startsWith('data:image/png;base64,')) throw new HttpError(400, 'invalid_screenshot', 'Screenshot must be a PNG data URL.');
    const bytes = Buffer.from(body.dataUrl.slice('data:image/png;base64,'.length), 'base64');
    if (bytes.length < 8 || bytes.length > 8 * 1024 * 1024 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new HttpError(400, 'invalid_screenshot', 'Screenshot is invalid or too large.');
    const directory = path.join(projectPath(id), 'screenshots');
    await mkdir(directory, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    const name = `screenshot-${stamp}-${randomUUID().slice(0, 8)}.png`;
    const filePath = path.join(directory, name);
    await writeFile(filePath, bytes);
    sendJson(response, 201, { ok: true, path: filePath });
    return;
  }
  throw new HttpError(405, 'method_not_allowed', 'Method is not supported for this route.');
}

const server = http.createServer(async (request, response) => {
  try {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const url = new URL(request.url || '/', `http://127.0.0.1:${PORT}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(request, response, url);
    } else if (request.method === 'GET' || request.method === 'HEAD') {
      await serveStatic(request, response, url.pathname);
    } else {
      throw new HttpError(405, 'method_not_allowed', 'Only local GET, HEAD, and API requests are supported.');
    }
  } catch (error) {
    if (response.headersSent) {
      response.destroy(error);
      return;
    }
    const status = error instanceof HttpError ? error.status : 500;
    const body = { error: { code: error.code || 'internal_error', message: status === 500 ? 'The local service encountered an unexpected error.' : error.message } };
    if (error.details !== undefined) body.error.details = error.details;
    if (status === 500) console.error(error);
    sendJson(response, status, body);
  }
});

async function seedExampleIfEmpty() {
  await mkdir(PROJECTS_ROOT, { recursive: true });
  const entries = (await readdir(PROJECTS_ROOT, { withFileTypes: true })).filter((entry) => entry.isDirectory());
  if (entries.length) return;
  const sample = JSON.parse((await readFile(path.join(ROOT, 'examples', 'folding-bracket.json'), 'utf8')).replace(/^\uFEFF/, ''));
  await createProject('folding-bracket', sample);
  console.log('Created the folding-bracket example project.');
}

await seedExampleIfEmpty();
server.listen(PORT, '127.0.0.1', () => console.log(`Structure Viewer listening at http://127.0.0.1:${PORT} using ${APP_DATA}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const set of clients.values()) for (const response of set) response.end();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  });
}

export { server };
