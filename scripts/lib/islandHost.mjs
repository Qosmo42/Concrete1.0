import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';

const root = fileURLToPath(new URL('../../', import.meta.url));
const host = '127.0.0.1';
async function freePort() {
  const probe = createServer();
  probe.listen(0, host);
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}
export const previewUrl = (origin, entry = 'club') =>
  origin + '/?autostart=1&island=1&quality=balanced&islandStart=' + encodeURIComponent(entry);
export async function isIslandHost(origin) {
  try {
    const res = await fetch(origin + '/src/map/landmarks/luobozhou-sunset-bar/IslandPreview.js', {
      signal: AbortSignal.timeout(1000),
      redirect: 'error',
    });
    return res.ok && (await res.text()).includes('function islandPreviewEntry(');
  } catch {
    return false;
  }
}

// The preview and the keyboard regression both use an independent, throwaway
// database. Do not inherit a production DATA_DIR or any service credentials.
export async function startIslandHost(port = 0) {
  const chosen = port || (await freePort());
  const origin = 'http://' + host + ':' + chosen;
  const dir = await mkdtemp(join(tmpdir(), 'lz-island-'));
  const server = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { NODE_ENV: 'development', HOST: host, PORT: String(chosen), DATA_DIR: dir, PATH: process.env.PATH },
  });
  const exited = once(server, 'exit');
  async function close() {
    if (server.exitCode === null && server.signalCode === null) server.kill('SIGTERM');
    await exited;
    await rm(dir, { recursive: true, force: true });
  }
  try {
    for (let i = 0; i < 75; i++) {
      if (server.exitCode !== null) break;
      if (await isIslandHost(origin)) return { origin, close, exited };
      await delay(140);
    }
    throw new Error('本机试玩服务启动失败，请检查端口与 Node 版本');
  } catch (err) {
    await close();
    throw err;
  }
}
