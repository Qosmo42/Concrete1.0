const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createDb } = require('../../src/db');
const { createApp } = require('../../src/app');

const FAR_DATE = '2099-06-15';
const FAR_DATE_2 = '2099-06-16';
const PROJECT_ROOT = path.resolve(__dirname, '../..');

function startTestServer(dbFile = ':memory:', appOpts = {}) {
  const db = createDb(dbFile);
  const app = createApp(db, appOpts);
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      const base = `http://127.0.0.1:${port}`;
      resolve({
        db,
        app,
        server,
        base,
        resetDb() {
          db.exec("DELETE FROM bookings; DELETE FROM sqlite_sequence WHERE name = 'bookings';");
        },
        close() {
          return new Promise((res) => {
            server.close(() => {
              if (db.open) db.close();
              res();
            });
          });
        },
      });
    });
  });
}

async function api(base, method, urlPath, body, headers = {}) {
  const init = {
    method,
    headers: { ...headers },
  };
  if (body !== undefined) {
    if (typeof body === 'string' || Buffer.isBuffer(body)) {
      init.body = body;
    } else {
      if (!init.headers['content-type'] && !init.headers['Content-Type']) {
        init.headers['content-type'] = 'application/json';
      }
      init.body = JSON.stringify(body);
    }
  }
  const res = await fetch(base + urlPath, init);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, body: json };
}

function rawHttp(base, method, rawPath, headers = {}, body = undefined) {
  const u = new URL(base);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: rawPath,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, headers: res.headers, text, body: json });
        });
      }
    );
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

function makeTempDir(prefix = 'room-booking-edge-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

module.exports = {
  FAR_DATE,
  FAR_DATE_2,
  PROJECT_ROOT,
  startTestServer,
  api,
  rawHttp,
  makeTempDir,
  cleanupDir,
};
