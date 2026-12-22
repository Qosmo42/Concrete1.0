import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import forge from 'node-forge';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PASS_JSON = {
  description: 'Дисконтная карта «Тест»',
  organizationName: 'Карточки',
  serialNumber: 'http-test-1',
  barcodes: [{ format: 'PKBarcodeFormatQR', message: 'HELLO-HTTP', messageEncoding: 'iso-8859-1' }]
};
const VALID_PAYLOAD = {
  passJson: PASS_JSON,
  images: { 'icon.png': PNG_1X1 }
};

const TOKEN = 'test-access-token_7f3a9b2c';

interface RunningServer {
  child: ChildProcess;
  baseUrl: string;
  output: () => string;
  stop: () => Promise<void>;
}

const servers: RunningServer[] = [];
let tempDir: string;
let fixture: { p12: string; wwdr: string };

function cleanEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('PASS_') || key.startsWith('WWDR_')) continue;
    env[key] = value;
  }
  // Изолируем тесты от реального .env.pass разработчика.
  env.PASS_ENV_FILE = join(tmpdir(), 'kartochki-pass-env-file-absent');
  return { ...env, ...extra };
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = (probe.address() as AddressInfo).port;
      probe.close(() => resolve(port));
    });
  });
}

function stopChild(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    child.once('exit', finish);
    child.kill();
    setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      finish();
    }, 2000).unref();
  });
}

async function startServer(extra: Record<string, string>): Promise<RunningServer> {
  const port = await freePort();
  const child = spawn(process.execPath, ['tools/pass-server.mjs'], {
    cwd: ROOT,
    env: cleanEnv({ ...extra, PASS_HOST: '127.0.0.1', PASS_PORT: String(port) }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let output = '';
  const ready = new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`Сервис не запустился за 8 с: ${output}`));
    }, 8000);
    const onData = (chunk: Buffer) => {
      output += chunk.toString('utf8');
      if (!settled && output.includes('Сервис подписи «Карточек»:')) {
        settled = true;
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.once('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`Сервис завершился с кодом ${code}: ${output}`));
    });
  });
  const running: RunningServer = {
    child,
    baseUrl: `http://127.0.0.1:${port}`,
    output: () => output,
    stop: () => stopChild(child)
  };
  servers.push(running);
  try {
    await ready;
  } catch (e) {
    await running.stop();
    throw e;
  }
  return running;
}

function authHeader(token = TOKEN): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

beforeAll(() => {
  const { pki, pkcs12, md, asn1 } = forge;
  const keys = pki.rsa.generateKeyPair(1024);
  const cert = pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 86_400_000);
  cert.validity.notAfter = new Date(Date.now() + 86_400_000 * 30);
  const attrs = [{ name: 'commonName', value: 'Pass Type ID: pass.test.cards' }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, md.sha256.create());

  tempDir = mkdtempSync(join(tmpdir(), 'kartochki-server-'));
  const p12 = join(tempDir, 'cert.p12');
  const wwdr = join(tempDir, 'wwdr.pem');
  writeFileSync(
    p12,
    Buffer.from(
      asn1.toDer(pkcs12.toPkcs12Asn1(keys.privateKey, [cert], 'secret', { algorithm: '3des' })).getBytes(),
      'binary'
    )
  );
  writeFileSync(wwdr, pki.certificateToPem(cert));
  fixture = { p12, wwdr };
}, 30_000);

afterAll(async () => {
  for (const server of servers) await server.stop();
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
});

describe('сервис подписи: авторизация по токену', () => {
  let api: RunningServer;

  beforeAll(async () => {
    api = await startServer({
      PASS_TOKEN: TOKEN,
      PASS_CERT: '',
      PASS_CERT_PASSWORD: '',
      WWDR_CERT: '',
      PASS_TYPE_ID: '',
      PASS_TEAM_ID: ''
    });
  });

  it('отклоняет /api/health и /api/pass без токена и с неверным токеном', async () => {
    for (const url of ['/api/health', '/api/pass']) {
      const none = await fetch(`${api.baseUrl}${url}`, { method: url === '/api/pass' ? 'POST' : 'GET' });
      expect(none.status).toBe(401);
      expect(none.headers.get('www-authenticate')).toContain('Bearer');
      expect((await none.json()) as { error: string }).toMatchObject({ error: expect.stringContaining('токен') });

      const wrong = await fetch(`${api.baseUrl}${url}`, {
        method: url === '/api/pass' ? 'POST' : 'GET',
        headers: authHeader('wrong-token')
      });
      expect(wrong.status).toBe(401);
      await wrong.text();

      const prefix = await fetch(`${api.baseUrl}${url}`, {
        method: url === '/api/pass' ? 'POST' : 'GET',
        headers: authHeader(`${TOKEN}-extra`)
      });
      expect(prefix.status).toBe(401);
      await prefix.text();
    }
  });

  it('принимает верный Bearer-токен и не раскрывает его в ответе', async () => {
    const res = await fetch(`${api.baseUrl}/api/health`, { headers: authHeader() });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const text = await res.text();
    expect(text).not.toContain(TOKEN);
    const data = JSON.parse(text) as {
      ok: boolean;
      authConfigured: boolean;
      configured: boolean;
      missing: string[];
    };
    expect(data.ok).toBe(true);
    expect(data.authConfigured).toBe(true);
    expect(data.configured).toBe(false);
    expect(data.missing).toContain('PASS_CERT');
  });

  it('обрабатывает HEAD с токеном и без него', async () => {
    const denied = await fetch(`${api.baseUrl}/api/health`, { method: 'HEAD' });
    expect(denied.status).toBe(401);
    expect(await denied.text()).toBe('');

    const allowed = await fetch(`${api.baseUrl}/api/health`, { method: 'HEAD', headers: authHeader() });
    expect(allowed.status).toBe(200);
    expect(await allowed.text()).toBe('');
  });

  it('проверяет метод и возвращает 405 с Allow', async () => {
    const getPass = await fetch(`${api.baseUrl}/api/pass`, { headers: authHeader() });
    expect(getPass.status).toBe(405);
    expect(getPass.headers.get('allow')).toBe('POST');
    await getPass.text();

    const postHealth = await fetch(`${api.baseUrl}/api/health`, { method: 'POST', headers: authHeader() });
    expect(postHealth.status).toBe(405);
    expect(postHealth.headers.get('allow')).toBe('GET, HEAD');
    await postHealth.text();

    const unknown = await fetch(`${api.baseUrl}/api/unknown`, { headers: authHeader() });
    expect(unknown.status).toBe(404);
    await unknown.text();
  });

  it('разрешает CORS только доверенным Origin', async () => {
    const evil = await fetch(`${api.baseUrl}/api/health`, {
      headers: { ...authHeader(), Origin: 'https://evil.example' }
    });
    expect(evil.status).toBe(403);
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
    await evil.text();

    const evilOptions = await fetch(`${api.baseUrl}/api/pass`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' }
    });
    expect(evilOptions.status).toBe(403);
    expect(evilOptions.headers.get('access-control-allow-origin')).toBeNull();

    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:4173', 'capacitor://localhost']) {
      const ok = await fetch(`${api.baseUrl}/api/health`, {
        headers: { ...authHeader(), Origin: origin }
      });
      expect(ok.status).toBe(200);
      expect(ok.headers.get('access-control-allow-origin')).toBe(origin);
      expect(ok.headers.get('vary')).toContain('Origin');
      await ok.text();
    }

    const preflight = await fetch(`${api.baseUrl}/api/pass`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5173' }
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    const allowedHeaders = preflight.headers.get('access-control-allow-headers') ?? '';
    expect(allowedHeaders).toContain('Authorization');
    expect(allowedHeaders).toContain('Content-Type');
  });

  it('не подписывает при ненастроенных сертификатах (503)', async () => {
    const res = await fetch(`${api.baseUrl}/api/pass`, {
      method: 'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_PAYLOAD)
    });
    expect(res.status).toBe(503);
    const data = (await res.json()) as { error: string };
    expect(data.error).toContain('не настроен');
    expect(data.error).toContain('PASS_CERT');
  });
});

describe('сервис подписи: подпись и валидация запросов', () => {
  let api: RunningServer;

  beforeAll(async () => {
    api = await startServer({
      PASS_TOKEN: TOKEN,
      PASS_CERT: fixture.p12,
      PASS_CERT_PASSWORD: 'secret',
      WWDR_CERT: fixture.wwdr,
      PASS_TYPE_ID: 'pass.test.cards',
      PASS_TEAM_ID: 'ABCDE12345'
    });
  });

  it('подписывает .pkpass по HTTP только с токеном', async () => {
    const denied = await fetch(`${api.baseUrl}/api/pass`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_PAYLOAD)
    });
    expect(denied.status).toBe(401);
    await denied.text();

    const res = await fetch(`${api.baseUrl}/api/pass`, {
      method: 'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_PAYLOAD)
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/vnd.apple.pkpass');
    expect(res.headers.get('content-disposition')).toContain('kartochki.pkpass');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');

    const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
    expect(Object.keys(zip).sort()).toEqual(['icon.png', 'manifest.json', 'pass.json', 'signature']);
    const passJson = JSON.parse(strFromU8(zip['pass.json'])) as Record<string, unknown>;
    expect(passJson.formatVersion).toBe(1);
    expect(passJson.passTypeIdentifier).toBe('pass.test.cards');
    expect(passJson.teamIdentifier).toBe('ABCDE12345');
    expect(zip['signature'].length).toBeGreaterThan(100);
  });

  it('отклоняет неверный Content-Type, пустое тело и некорректный JSON', async () => {
    const wrongType = await fetch(`${api.baseUrl}/api/pass`, {
      method: 'POST',
      headers: { ...authHeader(), 'Content-Type': 'text/plain' },
      body: '{}'
    });
    expect(wrongType.status).toBe(415);
    expect(((await wrongType.json()) as { error: string }).error).toContain('Content-Type');

    const empty = await fetch(`${api.baseUrl}/api/pass`, {
      method: 'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body: ''
    });
    expect(empty.status).toBe(400);
    await empty.text();

    const broken = await fetch(`${api.baseUrl}/api/pass`, {
      method: 'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body: '{"passJson":'
    });
    expect(broken.status).toBe(400);
    expect(((await broken.json()) as { error: string }).error).toContain('JSON');
  });

  it('отклоняет слишком большой запрос (413) и опасные имена изображений (400)', async () => {
    const huge = await fetch(`${api.baseUrl}/api/pass`, {
      method: 'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body: `"${'x'.repeat(4 * 1024 * 1024 + 16)}"`
    });
    expect(huge.status).toBe(413);
    expect(((await huge.json()) as { error: string }).error).toContain('4 МБ');

    const badName = await fetch(`${api.baseUrl}/api/pass`, {
      method: 'POST',
      headers: { ...authHeader(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ passJson: VALID_PAYLOAD.passJson, images: { 'icon.png': PNG_1X1, '../evil.png': PNG_1X1 } })
    });
    expect(badName.status).toBe(400);
    expect(((await badName.json()) as { error: string }).error).toContain('Недопустимое имя');
  });
});

describe('сервис подписи: .env.pass', () => {
  it('читает токен и сертификаты из файла окружения, не переопределяя систему', async () => {
    const envFile = join(tempDir, 'pass.env');
    writeFileSync(
      envFile,
      [
        '# тестовый файл',
        `PASS_TOKEN="${TOKEN}"`,
        'PASS_CERT=' + fixture.p12,
        "PASS_CERT_PASSWORD='secret'",
        'WWDR_CERT=' + fixture.wwdr,
        'PASS_TYPE_ID=pass.test.env',
        'PASS_TEAM_ID=TEAM123456',
        ''
      ].join('\n')
    );
    const api = await startServer({ PASS_ENV_FILE: envFile });
    expect(api.output()).not.toContain(TOKEN);

    const res = await fetch(`${api.baseUrl}/api/health`, { headers: authHeader() });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { configured: boolean; passTypeIdentifier?: string; teamIdentifier?: string };
    expect(data.configured).toBe(true);
    expect(data.passTypeIdentifier).toBe('pass.test.env');
    expect(data.teamIdentifier).toBe('TEAM123456');
  });
});
