import { spawn, spawnSync } from 'node:child_process';

const children = [];

function start(name, cmd, args, cwd = process.cwd()) {
  const child = spawn(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  children.push(child);
  return child;
}

// 1. Start Express API (8787)
start('api', 'node', ['backend/server.js']);

// 2. Start Vite Frontend (5173)
start('web', 'npx', ['vite', '--port', '5173']);

// 3. Start Python ML service (8000) if python + uvicorn are available
const pyCheck = spawnSync('python', ['-c', 'import uvicorn, fastapi'], { stdio: 'ignore', shell: process.platform === 'win32' });
if (pyCheck.status === 0) {
  console.log('[ml] Python FastAPI detected — starting Sadak Saathi ML service on port 8000...');
  start('ml', 'python', ['main.py'], `${process.cwd()}/machine`);
} else {
  console.log('[ml] Python FastAPI/uvicorn not installed — skipping ML service (API will use fallback mode).');
}

function shutdown() {
  for (const child of children) {
    try { child.kill(); } catch {}
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
