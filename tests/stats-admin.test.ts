import { afterEach, describe, expect, it } from 'vitest';
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = path.join(ROOT, 'tools', 'stats-server.mjs');

interface Started {
  child: ChildProcessByStdio<null, Readable, Readable>;
  base: string;
  dir: string;
  dataFile: string;
}

const started: Started[] = [];

async function startServer(extraArgs: string[]): Promise<Started> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kartochki-admin-'));
  const dataFile = path.join(dir, 'events.json');
  const child = spawn(
    process.execPath,
    [
      SERVER,
      '--port',
      '0',
      '--host',
      '127.0.0.1',
      '--origin',
      'https://cards.example',
      '--data',
      dataFile,
      ...extraArgs
    ],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8');
  });
  const collectUrl = await new Promise<string>((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error(`Сервер не запустился: ${stderr}`)), 10_000);
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString('utf8');
      const match = out.match(/https?:\/\/[^\s]+\/collect/);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Сервер завершился раньше времени (${code}): ${stderr}`));
    });
  });
  const result: Started = {
    child,
    base: collectUrl.replace(/\/collect$/, ''),
    dir,
    dataFile
  };
  started.push(result);
  return result;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

afterEach(async () => {
  while (started.length) {
    const item = started.pop() as Started;
    if (item.child.exitCode === null) {
      await new Promise<void>((resolve) => {
        item.child.once('exit', () => resolve());
        item.child.kill();
        setTimeout(resolve, 2000);
      });
    }
    fs.rmSync(item.dir, { recursive: true, force: true });
  }
});

describe('админ-доступ к анонимной статистике', () => {
  it('без токена админ-пути не раскрываются (404)', async () => {
    const srv = await startServer([]);
    expect((await fetch(`${srv.base}/admin`)).status).toBe(404);
    expect((await fetch(`${srv.base}/api/admin/stats?token=any`)).status).toBe(404);
  });

  it('требует токен, отдаёт сводку и панель без кэширования и без утечки токена', async () => {
    const token = 'admin-secret-token-12345';
    const srv = await startServer(['--admin-token', token]);

    const collect = await fetch(`${srv.base}/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'profile_created' })
    });
    expect(collect.status).toBe(204);

    const noAuth = await fetch(`${srv.base}/api/admin/stats`);
    expect(noAuth.status).toBe(401);
    expect(noAuth.headers.get('cache-control')).toBe('no-store');
    expect(noAuth.headers.get('www-authenticate')).toContain('Bearer');

    const wrong = await fetch(`${srv.base}/api/admin/stats`, {
      headers: { Authorization: 'Bearer wrong-token' }
    });
    expect(wrong.status).toBe(401);

    const wrongQuery = await fetch(`${srv.base}/admin?token=wrong-token`);
    expect(wrongQuery.status).toBe(401);

    const stats = await fetch(`${srv.base}/api/admin/stats`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(stats.status).toBe(200);
    expect(stats.headers.get('cache-control')).toBe('no-store');
    expect(stats.headers.get('content-type')).toContain('application/json');
    const body = (await stats.json()) as {
      accountsCreated: number;
      totals: Record<string, number>;
      days: Record<string, Record<string, number>>;
    };
    expect(body.accountsCreated).toBe(1);
    expect(body.totals.profile_created).toBe(1);
    expect(body.totals.app_open).toBe(0);
    expect(body.days[todayUtc()]).toEqual({ profile_created: 1 });

    const page = await fetch(`${srv.base}/admin`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(page.status).toBe(200);
    expect(page.headers.get('content-type')).toContain('text/html');
    expect(page.headers.get('cache-control')).toBe('no-store');
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
    const html = await page.text();
    expect(html).toContain('Анонимная статистика');
    expect(html).toContain('/api/admin/stats');
    expect(html).not.toContain(token);

    const queryStats = await fetch(`${srv.base}/api/admin/stats?token=${encodeURIComponent(token)}`);
    expect(queryStats.status).toBe(200);
    expect(((await queryStats.json()) as { accountsCreated: number }).accountsCreated).toBe(1);

    const post = await fetch(`${srv.base}/api/admin/stats`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET');

    const raw = fs.readFileSync(srv.dataFile, 'utf8');
    expect(raw).not.toContain(token);
    expect(raw).not.toContain('127.0.0.1');
  });
});
