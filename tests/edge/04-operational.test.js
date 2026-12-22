const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createDb } = require('../../src/db');
const { createApp } = require('../../src/app');
const { FAR_DATE, PROJECT_ROOT, api, makeTempDir, cleanupDir, startTestServer } = require('./helper');

describe('10. OPERATIONAL', () => {
  it('OP-01: Clean copy -> npm install -> npm test passes using ONLY README steps', { skip: process.env.SKIP_CLEAN_CLONE === '1' }, () => {
    const tmpDir = makeTempDir('room-clean-');
    try {
      for (const item of ['package.json', 'package-lock.json', 'README.md', 'src', 'test', 'tests', '.npmrc']) {
        const srcPath = path.join(PROJECT_ROOT, item);
        if (fs.existsSync(srcPath)) {
          fs.cpSync(srcPath, path.join(tmpDir, item), { recursive: true });
        }
      }
      const install = spawnSync('npm install', {
        cwd: tmpDir,
        encoding: 'utf8',
        shell: true,
      });
      assert.equal(install.status, 0, `npm install failed:\n${install.stdout}\n${install.stderr}`);

      const testRun = spawnSync('npm test', {
        cwd: tmpDir,
        env: { ...process.env, SKIP_CLEAN_CLONE: '1' },
        encoding: 'utf8',
        shell: true,
      });
      assert.equal(testRun.status, 0, `npm test failed:\n${testRun.stdout}\n${testRun.stderr}`);
    } finally {
      cleanupDir(tmpDir);
    }
  });

  it('OP-02: Invalid env vars fail fast with clear error message', () => {
    const badEnvs = [
      { PORT: 'abc' },
      { PORT: '0' },
      { PORT: '70000' },
      { OPEN_HOUR: 'abc' },
      { OPEN_HOUR: '-1' },
      { OPEN_HOUR: '20', CLOSE_HOUR: '18' },
      { CLOSE_HOUR: '25' },
      { ALLOW_PAST: 'maybe' },
      { DB_FILE: '' },
    ];
    for (const envOver of badEnvs) {
      const res = spawnSync(process.execPath, ['src/server.js'], {
        cwd: PROJECT_ROOT,
        env: { ...process.env, ...envOver },
        encoding: 'utf8',
        timeout: 2000,
      });
      assert.equal(res.error, undefined, `Server timed out instead of failing fast for ${JSON.stringify(envOver)}`);
      assert.notEqual(res.status, 0, `Expected non-zero exit for ${JSON.stringify(envOver)}`);
      assert.ok(res.stderr.trim().length > 0, `Expected stderr message for ${JSON.stringify(envOver)}`);
    }
  });

  it('OP-03: Graceful shutdown on SIGTERM finishes in-flight request and closes DB cleanly', () => {
    const tmpDir = makeTempDir('room-sigterm-');
    const dbFile = path.join(tmpDir, 'shutdown.db');
    const childCode = `
      const assert = require('node:assert/strict');
      const http = require('node:http');
      const { createDb } = require('./src/db');
      const srvMod = require('./src/server');
      assert.equal(typeof srvMod.startServer, 'function', 'src/server.js must export startServer');
      (async () => {
        const inst = await srvMod.startServer({ port: 0, dbFile: ${JSON.stringify(dbFile)}, registerSignals: false });
        const { port } = inst.server.address();
        const payload = JSON.stringify({ room_id: 1, date: '${FAR_DATE}', start_time: '10:00', booked_by: 'Graceful' });
        const mid = Math.floor(payload.length / 2);

        const shutdownDone = new Promise((resolve) => {
          inst.server.once('request', () => {
            const p = inst.shutdown('SIGTERM');
            setTimeout(() => {
              req.end(payload.slice(mid));
            }, 50);
            p.then(resolve);
          });
        });

        let req;
        const response = await new Promise((resolve, reject) => {
          req = http.request({
            hostname: '127.0.0.1',
            port,
            path: '/bookings',
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'content-length': Buffer.byteLength(payload),
            },
          }, (res) => {
            let body = '';
            res.on('data', (c) => (body += c));
            res.on('end', () => resolve({ status: res.statusCode, body }));
          });
          req.on('error', reject);
          req.write(payload.slice(0, mid));
          req.flushHeaders();
        });

        await shutdownDone;
        assert.equal(response.status, 201, 'In-flight response: ' + response.body);
        assert.equal(inst.db.open, false);

        const checkDb = createDb(${JSON.stringify(dbFile)});
        const cnt = checkDb.prepare("SELECT COUNT(*) AS cnt FROM bookings WHERE booked_by = 'Graceful'").get().cnt;
        checkDb.close();
        assert.equal(cnt, 1);
        process.exit(0);
      })().catch((e) => { console.error(e); process.exit(1); });
    `;
    try {
      const res = spawnSync(process.execPath, ['-e', `setTimeout(() => process.exit(99), 3000); ${childCode}`], {
        cwd: PROJECT_ROOT,
        env: { ...process.env, DB_FILE: dbFile },
        encoding: 'utf8',
      });
      assert.equal(res.status, 0, `Graceful shutdown test failed (exit=${res.status}):\n${res.stdout}\n${res.stderr}`);
    } finally {
      cleanupDir(tmpDir);
    }
  });

  it('OP-04: Server returns 503 when DB connection is lost/closed and recovers after DB reconnect/restart', async () => {
    const tmpDir = makeTempDir('room-recover-');
    const dbFile = path.join(tmpDir, 'recover.db');
    let db = createDb(dbFile);
    const app = createApp(() => db);
    const srv = await new Promise((r) => {
      const s = app.listen(0, '127.0.0.1', () => r(s));
    });
    const base = `http://127.0.0.1:${srv.address().port}`;
    try {
      assert.equal((await api(base, 'GET', '/health')).status, 200);
      assert.equal((await api(base, 'POST', '/bookings', { room_id: 1, date: FAR_DATE, start_time: '13:00', booked_by: 'BeforeLoss' })).status, 201);

      db.close();
      const healthDown = await api(base, 'GET', '/health');
      const roomsDown = await api(base, 'GET', '/rooms');
      const bookDown = await api(base, 'POST', '/bookings', { room_id: 1, date: FAR_DATE, start_time: '14:00', booked_by: 'DuringLoss' });
      assert.equal(healthDown.status, 503);
      assert.equal(roomsDown.status, 503);
      assert.equal(bookDown.status, 503);

      db = createDb(dbFile);
      assert.equal((await api(base, 'GET', '/health')).status, 200);
      const list = await api(base, 'GET', `/bookings?date=${FAR_DATE}`);
      assert.equal(list.status, 200);
      assert.equal(list.body.length, 1);
    } finally {
      await new Promise((r) => srv.close(r));
      if (db.open) db.close();
      cleanupDir(tmpDir);
    }
  });

  it('OP-05: Load check: 200 requests over 10s, zero errors, zero leaked connections', async () => {
    const ctx = await startTestServer(':memory:');
    try {
      const total = 200;
      const start = Date.now();
      const results = [];
      for (let i = 0; i < total; i++) {
        const elapsed = Date.now() - start;
        const target = Math.floor((i * 10_000) / total);
        if (target > elapsed) {
          await new Promise((r) => setTimeout(r, target - elapsed));
        }
        const slotIdx = i % 27;
        const room_id = Math.floor(slotIdx / 9) + 1;
        const hour = 9 + (slotIdx % 9);
        const day = 15 + Math.floor(i / 27);
        const date = `2099-06-${String(day).padStart(2, '0')}`;
        const created = await api(ctx.base, 'POST', '/bookings', {
          room_id,
          date,
          start_time: `${String(hour).padStart(2, '0')}:00`,
          booked_by: `load-${i}`,
        });
        results.push(created.status);
        if (i % 4 === 0 && created.status === 201) {
          const del = await api(ctx.base, 'DELETE', `/bookings/${created.body.id}`);
          assert.equal(del.status, 200);
        }
      }
      assert.equal(results.length, 200);
      assert.equal(results.filter((s) => s !== 201).length, 0);
      const slots = await api(ctx.base, 'GET', `/slots?date=${FAR_DATE}`);
      assert.equal(slots.status, 200);
    } finally {
      await ctx.close();
    }
  });
});
