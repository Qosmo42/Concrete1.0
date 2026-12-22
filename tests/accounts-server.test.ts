import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = path.join(ROOT, 'tools', 'accounts-server.mjs');
const ORIGIN = 'https://cards.example';
const ADMIN_TOKEN = 'admin-secret-token';

interface RunningServer {
  child: ChildProcessByStdio<null, Readable, Readable>;
  base: string;
}

function startServer(dataFile: string, extra: string[] = []): Promise<RunningServer> {
  const child = spawn(
    process.execPath,
    [
      SERVER,
      '--port',
      '0',
      '--host',
      '127.0.0.1',
      '--origin',
      ORIGIN,
      '--data',
      dataFile,
      '--secret',
      'test-accounts-secret',
      '--admin-token',
      ADMIN_TOKEN,
      ...extra
    ],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8');
  });
  return new Promise<RunningServer>((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error(`Сервер не запустился: ${stderr}`)), 15_000);
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString('utf8');
      const match = out.match(/http:\/\/[^\s]+\/api\/health/);
      if (match) {
        clearTimeout(timer);
        resolve({ child, base: match[0].replace(/\/api\/health$/, '') });
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Сервер завершился раньше времени (${code}): ${stderr}`));
    });
  });
}

async function stopServer(server: RunningServer | null): Promise<void> {
  if (!server || server.child.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    server.child.once('exit', () => resolve());
    server.child.kill();
    setTimeout(resolve, 2000);
  });
}

describe('сервер аккаунтов', () => {
  let dir = '';
  let dataFile = '';
  let running: RunningServer;
  let base = '';

  const post = (route: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kartochki-accounts-'));
    dataFile = path.join(dir, 'nested', 'accounts.json');
    running = await startServer(dataFile);
    base = running.base;
  });

  afterAll(async () => {
    await stopServer(running);
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('отвечает на health, CORS preflight и отклоняет чужие Origin и методы', async () => {
    const health = await fetch(`${base}/api/health`, { headers: { Origin: ORIGIN } });
    expect(health.status).toBe(200);
    expect(health.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(health.headers.get('cache-control')).toBe('no-store');
    expect(await health.json()).toMatchObject({ ok: true, service: 'accounts' });

    const preflight = await fetch(`${base}/api/accounts/login`, {
      method: 'OPTIONS',
      headers: { Origin: ORIGIN, 'Access-Control-Request-Headers': 'content-type, authorization' }
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(preflight.headers.get('access-control-allow-methods')).toContain('POST');
    expect(preflight.headers.get('access-control-allow-headers')).toContain('Authorization');

    const foreign = await fetch(`${base}/api/health`, { headers: { Origin: 'https://evil.example' } });
    expect(foreign.status).toBe(403);
    expect(foreign.headers.get('access-control-allow-origin')).toBeNull();

    expect((await fetch(`${base}/api/accounts/login`, { headers: { Origin: ORIGIN } })).status).toBe(405);
    expect((await post('/api/accounts/me', {})).status).toBe(405);
    expect((await fetch(`${base}/nope`)).status).toBe(404);

    const wrongType = await fetch(`${base}/api/accounts/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', Origin: ORIGIN },
      body: JSON.stringify({ username: 'Аня', password: 'password1' })
    });
    expect(wrongType.status).toBe(415);
    const badJson = await post('/api/accounts/register', '{');
    expect(badJson.status).toBe(400);
    expect((await post('/api/accounts/register', {})).status).toBe(400);
    expect((await post('/api/accounts/register', { username: 'аб', password: 'password1' })).status).toBe(400);
    expect((await post('/api/accounts/register', { username: 'Аня', password: 'short' })).status).toBe(400);
  });

  it('регистрирует, проверяет пароль, выдаёт токен и не хранит пароль открытым', async () => {
    const res = await post('/api/accounts/register', { username: '  Аня  ', password: 'password1' });
    expect(res.status).toBe(201);
    const data = (await res.json()) as {
      account: { id: string; username: string; createdAt: number };
      token: string;
      expiresAt: number;
    };
    expect(data.account.id).toMatch(/^[a-f0-9]{32}$/);
    expect(data.account.username).toBe('Аня');
    expect(data.account.createdAt).toBeGreaterThan(0);
    expect(data.token).toBeTruthy();
    expect(data.expiresAt).toBeGreaterThan(Date.now());

    const raw = fs.readFileSync(dataFile, 'utf8');
    expect(raw).not.toContain('password1');
    expect(raw).not.toContain(data.token);
    const stored = JSON.parse(raw) as { accounts: Array<Record<string, unknown>> };
    expect(stored.accounts).toHaveLength(1);
    expect(Object.keys(stored.accounts[0]).sort()).toEqual(
      ['createdAt', 'hash', 'id', 'salt', 'username', 'usernameKey'].sort()
    );

    expect((await post('/api/accounts/register', { username: 'аня', password: 'password2' })).status).toBe(409);
    expect((await post('/api/accounts/register', { username: 'Аня', password: 'password2' })).status).toBe(409);

    const wrong = await post('/api/accounts/login', { username: 'Аня', password: 'password2' });
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toEqual({ error: 'Неверное имя пользователя или пароль.' });
    const unknown = await post('/api/accounts/login', { username: 'Нет', password: 'password1' });
    expect(unknown.status).toBe(401);
    expect(await unknown.json()).toEqual({ error: 'Неверное имя пользователя или пароль.' });
    expect((await post('/api/accounts/login', { username: '', password: 'password1' })).status).toBe(400);

    const login = await post('/api/accounts/login', { username: 'аня', password: 'password1' });
    expect(login.status).toBe(200);
    const session = (await login.json()) as { account: { id: string; username: string }; token: string };
    expect(session.account).toEqual(data.account);
    expect(session.token).toBeTruthy();

    const me = await fetch(`${base}/api/accounts/me`, {
      headers: { Origin: ORIGIN, Authorization: `Bearer ${session.token}` }
    });
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ account: data.account });

    for (const bad of ['', 'Bearer', 'Bearer x.y', `Bearer ${session.token}x`]) {
      const denied = await fetch(`${base}/api/accounts/me`, {
        headers: { Origin: ORIGIN, ...(bad ? { Authorization: bad } : {}) }
      });
      expect(denied.status).toBe(401);
    }

    const logout = await post('/api/accounts/logout', {}, { Authorization: `Bearer ${session.token}` });
    expect(logout.status).toBe(204);
    expect((await post('/api/accounts/logout', {})).status).toBe(401);

    const wrongDelete = await post(
      '/api/accounts/delete',
      { password: 'wrong-pass' },
      { Authorization: `Bearer ${session.token}` }
    );
    expect(wrongDelete.status).toBe(401);
    expect(await wrongDelete.json()).toEqual({ error: 'Неверный пароль.' });

    const deleted = await post(
      '/api/accounts/delete',
      { password: 'password1' },
      { Authorization: `Bearer ${session.token}` }
    );
    expect(deleted.status).toBe(204);
    expect(
      (await fetch(`${base}/api/accounts/me`, { headers: { Authorization: `Bearer ${session.token}` } })).status
    ).toBe(401);
    expect((await post('/api/accounts/login', { username: 'Аня', password: 'password1' })).status).toBe(401);
  });

  it('ограничивает число неудачных попыток входа', async () => {
    await post('/api/accounts/register', { username: 'Боря', password: 'password1' });
    for (let i = 0; i < 10; i++) {
      const failed = await post('/api/accounts/login', { username: 'Боря', password: 'wrong-pass' });
      expect(failed.status).toBe(401);
    }
    const blocked = await post('/api/accounts/login', { username: 'Боря', password: 'password1' });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await blocked.json()).toEqual({ error: 'Слишком много попыток. Попробуйте позже.' });

    // Ограничение действует по имени, другой пользователь не блокируется.
    const anya = await post('/api/accounts/register', { username: 'Вера', password: 'password1' });
    expect(anya.status).toBe(201);
  });

  it('показывает админке только количество аккаунтов и защищает её токеном', async () => {
    const denied = await fetch(`${base}/api/admin/accounts`);
    expect(denied.status).toBe(401);
    const wrong = await fetch(`${base}/api/admin/accounts`, {
      headers: { Authorization: 'Bearer nope' }
    });
    expect(wrong.status).toBe(401);

    const ok = await fetch(`${base}/api/admin/accounts`, {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` }
    });
    expect(ok.status).toBe(200);
    const payload = (await ok.json()) as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(['accountsCreated', 'generatedAt', 'version']);
    expect(payload.accountsCreated).toBe(2);
    expect(JSON.stringify(payload)).not.toContain('Боря');
    expect(JSON.stringify(payload)).not.toContain('Вера');

    const html = await fetch(`${base}/admin?token=${ADMIN_TOKEN}`);
    expect(html.status).toBe(200);
    expect(html.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(await html.text()).toContain('Аккаунты «Карточек»');
  });

  it('сохраняет аккаунты на диске между перезапусками', async () => {
    await stopServer(running);
    running = await startServer(dataFile);
    base = running.base;
    const login = await post('/api/accounts/login', { username: 'Вера', password: 'password1' });
    expect(login.status).toBe(200);
    const admin = await fetch(`${base}/api/admin/accounts`, {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` }
    });
    expect(((await admin.json()) as { accountsCreated: number }).accountsCreated).toBe(2);
  });

  it('не запускается при повреждённом файле аккаунтов', async () => {
    const brokenDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kartochki-accounts-broken-'));
    const brokenFile = path.join(brokenDir, 'accounts.json');
    fs.writeFileSync(brokenFile, '{oops', 'utf8');
    await expect(startServer(brokenFile)).rejects.toThrow(/раньше времени|повреждён/);
    fs.rmSync(brokenDir, { recursive: true, force: true });
  });
});
