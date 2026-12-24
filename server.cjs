// Local shared-state server. Run with Node.js 22.13 or newer.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');
const siteDir = fs.existsSync(path.join(__dirname, 'site', 'index.html')) ? path.join(__dirname, 'site') : __dirname;
const core = require(path.join(siteDir, 'core.js'));
const db = new DatabaseSync(process.env.TEUM_DB || path.join(__dirname, 'teum.sqlite'));
db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS states (mode TEXT PRIMARY KEY, data TEXT NOT NULL)');
const read = db.prepare('SELECT data FROM states WHERE mode = ?');
const write = db.prepare('INSERT INTO states(mode,data) VALUES (?,?) ON CONFLICT(mode) DO UPDATE SET data=excluded.data');
function get(mode, actor) {
  const key = mode === 'demo' ? 'demo:' + actor : mode;
  const row = read.get(key);
  if (row) {
    const state = JSON.parse(row.data);
    if (mode !== 'demo' || state.spots.some(s => s.day >= core.dayAt(Date.now() + 86400000))) return state;
  }
  const initial = mode === 'demo' ? core.demo(Date.now(), actor) : core.empty();
  write.run(key, JSON.stringify(initial));
  return initial;
}
const storageKey = (mode, actor) => mode === 'demo' ? 'demo:' + actor : mode;
function reply(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
const files = { '/': ['index.html','text/html'], '/index.html': ['index.html','text/html'],
  '/style.css': ['style.css','text/css'], '/core.js': ['core.js','text/javascript'],
  '/app.js': ['app.js','text/javascript'], '/favicon.svg': ['favicon.svg','image/svg+xml'] };
http.createServer((req, res) => {
  if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host || '')) {
    return reply(res, 403, { error: '로컬 주소에서만 이용할 수 있습니다.' });
  }
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/state' || url.pathname === '/api/command') {
    const mode = url.searchParams.get('mode');
    const token = req.headers['x-teum-token'];
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))
      return reply(res, 401, { error: '기기 식별 정보가 필요합니다.' });
    const actor = createHash('sha256').update(token).digest('hex');
    if (!['real','demo'].includes(mode)) return reply(res, 400, { error: '잘못된 모드입니다.' });
    if (req.headers.origin) {
      try {
        if (new URL(req.headers.origin).host !== req.headers.host)
          return reply(res, 403, { error: '허용되지 않은 요청입니다.' });
      } catch (_) { return reply(res, 403, { error: '허용되지 않은 요청입니다.' }); }
    }
    if (url.pathname === '/api/state' && req.method === 'GET') return reply(res, 200, { state: get(mode, actor) });
    if (url.pathname !== '/api/command' || req.method !== 'POST' ||
        !String(req.headers['content-type']).startsWith('application/json'))
      return reply(res, 405, { error: '허용되지 않은 요청입니다.' });
    let body = '', tooLarge = false;
    req.on('data', chunk => { body += chunk; if (body.length > 16384) { tooLarge = true; req.destroy(); } });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        const cmd = JSON.parse(body);
        db.exec('BEGIN IMMEDIATE');
        try {
          const state = core.apply(get(mode, actor), { ...cmd, actor });
          write.run(storageKey(mode, actor), JSON.stringify(state));
          db.exec('COMMIT');
          reply(res, 200, { state });
        } catch (error) { db.exec('ROLLBACK'); throw error; }
      } catch (error) { reply(res, 400, { error: error.message || '요청을 확인해 주세요.' }); }
    });
    return;
  }
  const file = files[url.pathname];
  if (!file || req.method !== 'GET') { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8', 'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff' });
  if (file[0] === 'index.html') {
    res.end(fs.readFileSync(path.join(siteDir, file[0]), 'utf8').replace('data-backend="local"', 'data-backend="server"'));
    return;
  }
  fs.createReadStream(path.join(siteDir, file[0])).pipe(res);
}).listen(Number(process.env.PORT || 4173), '127.0.0.1', function () {
  console.log('틈주차 로컬 서버 http://127.0.0.1:' + this.address().port);
});
