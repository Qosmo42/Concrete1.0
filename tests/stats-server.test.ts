import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = path.join(ROOT, 'tools', 'stats-server.mjs');

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

describe('сервер анонимной статистики', () => {
  let child: ChildProcessByStdio<null, Readable, Readable>;
  let dir = '';
  let dataFile = '';
  let url = '';
  let stderr = '';

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kartochki-stats-'));
    dataFile = path.join(dir, 'nested', 'events.json');
    child = spawn(
      process.execPath,
      [SERVER, '--port', '0', '--host', '127.0.0.1', '--origin', 'https://cards.example', '--data', dataFile],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    url = await new Promise<string>((resolve, reject) => {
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
  });

  afterAll(async () => {
    if (child && child.exitCode === null) {
      await new Promise<void>((resolve) => {
        child.once('exit', () => resolve());
        child.kill();
        setTimeout(resolve, 2000);
      });
    }
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  function post(body: string, headers: Record<string, string> = {}) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body
    });
  }

  it('отвечает на CORS preflight и отклоняет лишние методы', async () => {
    const preflight = await fetch(url, { method: 'OPTIONS', headers: { Origin: 'https://cards.example' } });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('https://cards.example');
    expect(preflight.headers.get('access-control-allow-methods')).toContain('POST');

    const get = await fetch(url);
    expect(get.status).toBe(405);
    expect(get.headers.get('allow')).toContain('POST');

    const other = await fetch(url.replace('/collect', '/nope'), { method: 'POST', body: '{}' });
    expect(other.status).toBe(404);
  });

  it('принимает только известные события и хранит одни счётчики без данных карт и клиента', async () => {
    const headers = {
      Origin: 'https://cards.example',
      'User-Agent': 'SecretAgent/1.0',
      'X-Forwarded-For': '203.0.113.7',
      Cookie: 'session=secret-cookie'
    };
    expect((await post(JSON.stringify({ event: 'app_open' }), headers)).status).toBe(204);
    expect((await post(JSON.stringify({ event: 'app_open' }), headers)).status).toBe(204);
    expect((await post(JSON.stringify({ event: 'card_added' }), headers)).status).toBe(204);
    // Лишние поля с данными карты не сохраняются и не мешают учёту события.
    expect(
      (
        await post(
          JSON.stringify({
            event: 'card_removed',
            number: '9999888877776666',
            name: 'Секретный магазин',
            token: 'pass-token'
          }),
          headers
        )
      ).status
    ).toBe(204);

    const unknown = await post(JSON.stringify({ event: 'open_card' }), headers);
    expect(unknown.status).toBe(400);
    const missing = await post(JSON.stringify({ event: 42 }), headers);
    expect(missing.status).toBe(400);
    const badJson = await post('{', headers);
    expect(badJson.status).toBe(400);
    const wrongType = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ event: 'app_open' })
    });
    expect(wrongType.status).toBe(415);
    const huge = await post(JSON.stringify({ event: 'app_open', pad: 'x'.repeat(2000) }), headers);
    expect(huge.status).toBe(413);

    const raw = fs.readFileSync(dataFile, 'utf8');
    const data = JSON.parse(raw) as { version: number; days: Record<string, Record<string, number>> };
    expect(data.version).toBe(1);
    expect(data.days[todayUtc()]).toEqual({ app_open: 2, card_added: 1, card_removed: 1 });
    for (const secret of [
      '9999888877776666',
      'Секретный магазин',
      'pass-token',
      'SecretAgent',
      '203.0.113.7',
      'secret-cookie',
      '127.0.0.1'
    ]) {
      expect(raw).not.toContain(secret);
    }
  });
});
