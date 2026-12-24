const { app, BrowserWindow, ipcMain, shell, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { Client, Authenticator } = require('minecraft-launcher-core');
const { Auth } = require('msmc');
const extract = require('extract-zip');
const cp = require('child_process');

// Windows'ta oyun konsolsuz (javaw) ve launcher'dan bağımsız çalışır; log dosyaya yazılır, launcher açıkken buradan okunur
const _spawn = cp.spawn;
cp.spawn = function (cmd, args, opts) {
  if (process.platform === 'win32' && /java(w)?(\.exe)?"?$/i.test(String(cmd))) return spawnGame(cmd, args, opts);
  return _spawn.call(this, cmd, args, opts);
};
function spawnGame(cmd, args, opts) {
  const { EventEmitter } = require('events');
  const exe = String(cmd).replace(/java(\.exe)?$/i, (_, e) => 'javaw' + (e || ''));
  const logFile = path.join(gameRoot(), 'game.log');
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const fd = fs.openSync(logFile, 'w');
  const proc = _spawn(exe, args, { ...(opts || {}), detached: true, windowsHide: true, stdio: ['ignore', fd, fd] });
  fs.closeSync(fd);
  proc.unref();
  const fake = new EventEmitter();
  fake.stdout = new EventEmitter(); fake.stderr = new EventEmitter();
  fake.pid = proc.pid; fake.unref = () => {}; fake.kill = (...a) => proc.kill(...a);
  let pos = 0;
  const pump = () => {
    try {
      const size = fs.statSync(logFile).size;
      if (size > pos) {
        const b = Buffer.alloc(size - pos); const f = fs.openSync(logFile, 'r');
        fs.readSync(f, b, 0, b.length, pos); fs.closeSync(f); pos = size;
        fake.stdout.emit('data', b);
      }
    } catch {}
  };
  const timer = setInterval(pump, 400);
  proc.on('exit', code => setTimeout(() => { pump(); clearInterval(timer); fake.emit('close', code); }, 600));
  proc.on('error', e => { clearInterval(timer); send('log', 'Java başlatılamadı: ' + e.message); fake.emit('close', 1); });
  return fake;
}
const _exec = cp.exec;
cp.exec = function (cmd, ...rest) {
  if (typeof rest[0] === 'function') rest.unshift({ windowsHide: true });
  else if (rest[0] && typeof rest[0] === 'object') rest[0] = { ...rest[0], windowsHide: true };
  return _exec.call(this, cmd, ...rest);
};
const { Client: RpcClient } = require('@xhayper/discord-rpc');

let win;
const sessions = new Map(); // id -> Minecraft oturumu (bellekte)
const UA = { 'User-Agent': 'GaksMC-Launcher/1.0' };
const gameRoot = () => path.join(app.getPath('appData'), '.gaksmc');
const instDir = v => path.join(gameRoot(), 'instances', `${v}-fabric`);
const modsDir = v => path.join(instDir(v), 'mods');
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const manifestFile = () => path.join(app.getPath('userData'), 'mods.json');
const enc = encodeURIComponent;

const defaults = { username: 'Player', version: '', ram: 4, javaPath: '', loader: 'vanilla', discord: true, server: '', servers: [] };
function loadSettings() {
  try { return { ...defaults, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; }
  catch { return { ...defaults }; }
}
function saveSettings(s) {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2));
}
function loadManifest() { try { return JSON.parse(fs.readFileSync(manifestFile(), 'utf8')); } catch { return {}; } }
function saveManifest(m) { fs.mkdirSync(path.dirname(manifestFile()), { recursive: true }); fs.writeFileSync(manifestFile(), JSON.stringify(m, null, 2)); }
const send = (ch, data) => win && !win.isDestroyed() && win.webContents.send(ch, data);

async function getJSON(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`İstek başarısız (${r.status})`);
  return r.json();
}
async function download(url, dest) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`İndirilemedi (${r.status})`);
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1020, height: 660, minWidth: 900, minHeight: 600,
    backgroundColor: '#0a0507', autoHideMenuBar: true, title: 'GaksMC', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true }
  });
  win.loadFile('index.html');
}

ipcMain.handle('settings:get', () => loadSettings());
ipcMain.handle('settings:set', (_, s) => { saveSettings({ ...loadSettings(), ...s }); return true; });

ipcMain.handle('versions', async () => {
  const j = await getJSON('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json');
  return { latest: j.latest.release, list: j.versions.filter(v => v.type === 'release').map(v => v.id) };
});


// ---------- Fabric ----------
async function ensureFabric(mc) {
  const list = await getJSON(`https://meta.fabricmc.net/v2/versions/loader/${enc(mc)}`);
  if (!list.length) throw new Error(`${mc} için Fabric yok`);
  const lv = (list.find(x => x.loader.stable) || list[0]).loader.version;
  const id = `fabric-loader-${lv}-${mc}`;
  const dir = path.join(gameRoot(), 'versions', id);
  const file = path.join(dir, id + '.json');
  if (!fs.existsSync(file)) {
    fs.mkdirSync(dir, { recursive: true });
    const r = await fetch(`https://meta.fabricmc.net/v2/versions/loader/${enc(mc)}/${enc(lv)}/profile/json`, { headers: UA });
    if (!r.ok) throw new Error('Fabric profili indirilemedi');
    fs.writeFileSync(file, await r.text());
  }
  return id;
}

// ---------- Modrinth ----------
ipcMain.handle('mods:search', async (_, { query, version }) => {
  const q = async facets => {
    const j = await getJSON(`https://api.modrinth.com/v2/search?query=${enc(query || '')}&limit=20&index=${query ? 'relevance' : 'downloads'}&facets=${enc(JSON.stringify(facets))}`);
    return j.hits;
  };
  const map = ok => h => ({ id: h.project_id, title: h.title, author: h.author, desc: h.description, icon: h.icon_url, downloads: h.downloads, ok, last: (h.versions || []).slice(-1)[0] || '?' });
  let hits = await q([['project_type:mod'], ['categories:fabric'], [`versions:${version}`]]);
  if (hits.length) return hits.map(map(true));
  hits = await q([['project_type:mod'], ['categories:fabric']]); // bu sürümde yoksa tüm sürümlerde ara
  return hits.map(map(false));
});

async function installMod(pid, mc, seen = new Set()) {
  if (seen.has(pid)) return [];
  seen.add(pid);
  const [p, vs] = await Promise.all([
    getJSON(`https://api.modrinth.com/v2/project/${enc(pid)}`),
    getJSON(`https://api.modrinth.com/v2/project/${enc(pid)}/version?game_versions=${enc(JSON.stringify([mc]))}&loaders=${enc(JSON.stringify(['fabric']))}`)
  ]);
  if (!vs.length) throw new Error(`${p.title}: bu sürüm için uyumlu dosya yok`);
  const v = vs[0];
  const f = v.files.find(x => x.primary) || v.files[0];
  fs.mkdirSync(modsDir(mc), { recursive: true });
  const dest = path.join(modsDir(mc), f.filename);
  if (!fs.existsSync(dest)) await download(f.url, dest);
  const m = loadManifest();
  m[`${mc}|${f.filename}`] = { title: p.title, icon: p.icon_url || '' };
  saveManifest(m);
  const done = [p.title];
  for (const d of v.dependencies || []) {
    if (d.dependency_type === 'required' && d.project_id) {
      try { done.push(...await installMod(d.project_id, mc, seen)); } catch (e) { /* bağımlılık yoksa atla */ }
    }
  }
  return done;
}
ipcMain.handle('mods:install', async (_, { id, version }) => {
  try { return { ok: true, installed: await installMod(id, version) }; }
  catch (e) { return { ok: false, error: String(e.message || e) }; }
});
ipcMain.handle('mods:list', (_, version) => {
  const m = loadManifest();
  try {
    return fs.readdirSync(modsDir(version)).filter(f => f.endsWith('.jar')).map(f => {
      const info = m[`${version}|${f}`] || {};
      return { file: f, title: info.title || f.replace(/\.jar$/, ''), icon: info.icon || '', size: fs.statSync(path.join(modsDir(version), f)).size };
    });
  } catch { return []; }
});
ipcMain.handle('mods:remove', (_, { file, version }) => {
  const safe = path.basename(file);
  try { fs.unlinkSync(path.join(modsDir(version), safe)); } catch {}
  const m = loadManifest(); delete m[`${version}|${safe}`]; saveManifest(m);
  return true;
});
ipcMain.handle('mods:folder', (_, version) => { fs.mkdirSync(modsDir(version), { recursive: true }); shell.openPath(modsDir(version)); return true; });

// ---------- Hesaplar ----------
const accFile = () => path.join(app.getPath('userData'), 'accounts.json');
const encTok = s => safeStorage.isEncryptionAvailable() ? 'e:' + safeStorage.encryptString(s).toString('base64') : 'p:' + s;
const decTok = s => s.startsWith('e:') ? safeStorage.decryptString(Buffer.from(s.slice(2), 'base64')) : s.slice(2);
function saveAccounts(db) { fs.mkdirSync(path.dirname(accFile()), { recursive: true }); fs.writeFileSync(accFile(), JSON.stringify(db, null, 2)); }
function loadAccounts() {
  let db; try { db = JSON.parse(fs.readFileSync(accFile(), 'utf8')); } catch { db = { list: [], active: null }; }
  if (!db.list.length) {
    const n = loadSettings().username || 'Player';
    db.list.push({ id: 'off-' + n.toLowerCase(), type: 'offline', name: n });
    db.active = db.list[0].id; saveAccounts(db);
  }
  if (!db.list.some(a => a.id === db.active)) db.active = db.list[0].id;
  return db;
}
const activeAccount = () => { const db = loadAccounts(); return db.list.find(a => a.id === db.active); };

async function getSession(id) {
  let s = sessions.get(id);
  try { if (s && (typeof s.validate !== 'function' || await s.validate())) return s; } catch {}
  const db = loadAccounts(); const acc = db.list.find(a => a.id === id);
  if (!acc || !acc.token) throw new Error('Hesap oturumu yok, hesabı yeniden ekle');
  try {
    const xbox = await new Auth('select_account').refresh(decTok(acc.token));
    s = await xbox.getMinecraft();
    acc.token = encTok(xbox.save()); saveAccounts(db);
  } catch (e) { throw new Error('Oturum süresi dolmuş, hesabı yeniden ekle'); }
  sessions.set(id, s);
  return s;
}

ipcMain.handle('acc:list', () => {
  const db = loadAccounts();
  return { list: db.list.map(({ id, type, name, uuid }) => ({ id, type, name, uuid })), active: db.active };
});
ipcMain.handle('acc:addOffline', (_, name) => {
  name = String(name || '').trim().replace(/[^\w]/g, '').slice(0, 16);
  if (name.length < 3) return { ok: false, error: '3-16 karakter; harf, rakam veya _ kullan' };
  const db = loadAccounts(); const id = 'off-' + name.toLowerCase();
  if (!db.list.some(a => a.id === id)) db.list.push({ id, type: 'offline', name });
  db.active = id; saveAccounts(db);
  return { ok: true };
});
ipcMain.handle('acc:addMS', async () => {
  try {
    const xbox = await new Auth('select_account').launch('electron');
    const mc = await xbox.getMinecraft();
    const id = 'ms-' + mc.profile.id; const db = loadAccounts();
    const entry = { id, type: 'ms', name: mc.profile.name, uuid: mc.profile.id, token: encTok(xbox.save()) };
    const i = db.list.findIndex(a => a.id === id);
    if (i >= 0) db.list[i] = entry; else db.list.push(entry);
    db.active = id; saveAccounts(db); sessions.set(id, mc);
    return { ok: true };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
ipcMain.handle('acc:select', (_, id) => { const db = loadAccounts(); if (db.list.some(a => a.id === id)) { db.active = id; saveAccounts(db); } return true; });
ipcMain.handle('acc:remove', (_, id) => { const db = loadAccounts(); db.list = db.list.filter(a => a.id !== id); sessions.delete(id); saveAccounts(db); return true; });

// ---------- Kozmetik (skin / pelerin) ----------
async function mcApi(method, p, body, json = true) {
  const acc = activeAccount();
  if (!acc || acc.type !== 'ms') throw new Error('Kozmetik için Microsoft hesabı seç');
  const token = (await getSession(acc.id)).mclc().access_token;
  const headers = { ...UA, Authorization: 'Bearer ' + token };
  if (body && json) headers['Content-Type'] = 'application/json';
  const r = await fetch('https://api.minecraftservices.com' + p, { method, headers, body: body ? (json ? JSON.stringify(body) : body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  if (!r.ok) throw new Error((j && (j.errorMessage || j.error)) || `Hata (${r.status})`);
  return j;
}
const wrap = fn => async (_, a) => { try { return { ok: true, data: await fn(a) }; } catch (e) { return { ok: false, error: String(e.message || e) }; } };
ipcMain.handle('cos:get', wrap(() => mcApi('GET', '/minecraft/profile')));
ipcMain.handle('cos:skinFile', wrap(({ variant, b64 }) => {
  const fd = new FormData();
  fd.append('variant', variant);
  fd.append('file', new Blob([Buffer.from(b64, 'base64')], { type: 'image/png' }), 'skin.png');
  return mcApi('POST', '/minecraft/profile/skins', fd, false);
}));
ipcMain.handle('cos:skinCopy', wrap(async ({ variant, name }) => {
  const p = await getJSON(`https://api.mojang.com/users/profiles/minecraft/${enc(name)}`);
  const prof = await getJSON(`https://sessionserver.mojang.com/session/minecraft/profile/${p.id}`);
  const tex = JSON.parse(Buffer.from(prof.properties[0].value, 'base64').toString()).textures;
  if (!tex.SKIN) throw new Error('Bu oyuncunun skini yok');
  const v = tex.SKIN.metadata && tex.SKIN.metadata.model === 'slim' ? 'slim' : 'classic';
  return mcApi('POST', '/minecraft/profile/skins', { variant: v, url: tex.SKIN.url });
}));
ipcMain.handle('cos:cape', wrap(({ capeId }) => capeId
  ? mcApi('PUT', '/minecraft/profile/capes/active', { capeId })
  : mcApi('DELETE', '/minecraft/profile/capes/active')));

// ---------- Discord Rich Presence ----------
// Discord, durum göstermek için ücretsiz bir Application ID ister (bot/doğrulama gerekmez, ID herkese açıktır):
// discord.com/developers/applications > New Application > adını "GaksMC Launcher" yap > Application ID'yi aşağıya yapıştır.
const DISCORD_CLIENT_ID = '1584220980874842135';
const YT_URL = 'https://youtube.com/@Gaks_v310';
const appStart = new Date();
let rpc = null, rpcBusy = false;
let pres = { details: 'GaksMC Launcher', state: 'Menüde', start: appStart };
const rpcEnabled = () => !!DISCORD_CLIENT_ID && loadSettings().discord !== false;
function pushPresence() {
  if (!rpc || !rpc.user) return;
  rpc.user.setActivity({
    details: pres.details, state: pres.state || undefined, startTimestamp: pres.start,
    largeImageKey: 'logo', largeImageText: 'GaksMC Launcher',
    buttons: [{ label: 'YouTube', url: YT_URL }]
  }).catch(() => {});
}
function setPresence(details, state, newTimer) {
  pres = { details, state, start: newTimer instanceof Date ? newTimer : newTimer ? new Date() : appStart };
  pushPresence();
}
async function connectRpc() {
  if (rpc || rpcBusy || !rpcEnabled()) return;
  rpcBusy = true;
  const c = new RpcClient({ clientId: DISCORD_CLIENT_ID });
  c.on('ready', () => { rpc = c; pushPresence(); });
  c.on('disconnected', () => { rpc = null; });
  try { await c.login(); } catch { try { c.destroy(); } catch {} }
  rpcBusy = false;
}
ipcMain.handle('discord:set', async (_, on) => {
  saveSettings({ ...loadSettings(), discord: !!on });
  if (on) connectRpc();
  else if (rpc) { try { await rpc.user.clearActivity(); await rpc.destroy(); } catch {} rpc = null; }
  return !!DISCORD_CLIENT_ID;
});

// ---------- Java ----------
async function requiredJava(mc) {
  try {
    const man = await getJSON('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json');
    const v = man.versions.find(x => x.id === mc);
    if (v) { const j = await getJSON(v.url); return (j.javaVersion && j.javaVersion.majorVersion) || 8; }
  } catch {}
  const p = mc.split('.').map(Number);
  if (p[0] !== 1) return 21;
  if (p[1] > 20 || (p[1] === 20 && (p[2] || 0) >= 5)) return 21;
  return p[1] >= 17 ? 17 : 8;
}
function findJava(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = findJava(p); if (r) return r; }
    else if (e.name === 'java.exe' && path.basename(dir) === 'bin') return p;
  }
  return null;
}
async function ensureJava(major) {
  if (process.platform !== 'win32') return null;
  const dir = path.join(gameRoot(), 'runtime', `java-${major}`);
  let j = findJava(dir); if (j) return j;
  send('status', `Java ${major} indiriliyor (ilk seferde bir kez)...`);
  fs.mkdirSync(dir, { recursive: true });
  const zip = path.join(dir, 'jre.zip');
  await download(`https://api.adoptium.net/v3/binary/latest/${major}/ga/windows/x64/jre/hotspot/normal/eclipse`, zip);
  await extract(zip, { dir });
  try { fs.unlinkSync(zip); } catch {}
  j = findJava(dir); if (!j) throw new Error('Java kurulamadı');
  return j;
}
function diagnose(text) {
  if (/UnsupportedClassVersionError|class file version/i.test(text)) return 'Java sürümü uyumsuz. Java yolu alanını boş bırak, launcher doğru Java\'yı kendi indirir.';
  if (/Could not reserve enough space|Invalid maximum heap size/i.test(text)) return 'RAM ayarı çok yüksek, değeri düşür.';
  if (/Incompatible mod set|Mod resolution|Could not find required mod|requires .*(fabric|minecraft)/i.test(text)) return 'Bazı modlar bu sürümle uyumsuz ya da eksik bağımlılık var. Mod Kur > Kurulu modlar\'dan kaldırıp dene.';
  const lines = text.split('\n').filter(l => /exception|error|fatal/i.test(l)).slice(-3);
  return lines.length ? 'Son hata: ' + lines.join(' | ').slice(0, 300) : 'Oyun hata ile kapandı. Log kutusunun son satırlarına bak.';
}

// ---------- Başlat ----------
let gameStart = null, srvName = '';
const loaderName = s => (s.loader === 'fabric' ? 'Fabric' : 'Vanilla');
function gamePresence(s) {
  setPresence(srvName ? `Sunucuda: ${srvName}` : 'Minecraft oynuyor', `${s.version} · ${loaderName(s)}`, gameStart);
}
const atLeast120 = mc => { const p = mc.split('.').map(Number); return p[0] !== 1 || p[1] >= 20; };

ipcMain.handle('launch', async (_, opt) => {
  const s = { ...loadSettings(), ...opt };
  const srv = String(s.server || '').trim().replace(/^[a-z]+:\/\//i, '');
  s.server = srv;
  if (srv) s.servers = [srv, ...(s.servers || []).filter(x => x !== srv)].slice(0, 8);
  saveSettings(s);
  const launcher = new Client();
  try {
    const acc = activeAccount();
    const authorization = acc && acc.type === 'ms' ? (await getSession(acc.id)).mclc() : Authenticator.getAuth(acc ? acc.name : 'Player');
    const version = { number: s.version, type: 'release' };
    if (s.loader === 'fabric') {
      send('log', 'Fabric hazırlanıyor...');
      version.custom = await ensureFabric(s.version);
    }
    const opts = { authorization, root: gameRoot(), version, memory: { max: `${s.ram}G`, min: '1G' } };
    if (srv) opts.quickPlay = { type: atLeast120(s.version) ? 'multiplayer' : 'legacy', identifier: srv.includes(':') ? srv : srv };
    if (s.loader === 'fabric') opts.overrides = { gameDirectory: instDir(s.version) };
    if (s.javaPath) opts.javaPath = s.javaPath;
    else {
      try { const jp = await ensureJava(await requiredJava(s.version)); if (jp) opts.javaPath = jp; }
      catch (e) { send('log', 'Java indirilemedi, sistem Java kullanılacak: ' + (e.message || e)); }
    }

    launcher.on('progress', e => send('progress', { type: e.type, task: e.task, total: e.total }));
    let buf = '';
    const feed = m => {
      m = String(m); buf = (buf + '\n' + m).slice(-20000); send('log', m);
      const c = /Connecting to ([^\s,]+), (\d+)/.exec(m);
      if (c) { srvName = c[2] === '25565' ? c[1] : `${c[1]}:${c[2]}`; if (gameStart) gamePresence(s); }
      else if (/Starting integrated minecraft server/i.test(m)) { srvName = ''; if (gameStart) gamePresence(s); }
    };
    launcher.on('debug', feed);
    launcher.on('data', feed);
    launcher.on('close', code => { send('closed', { code, hint: code ? diagnose(buf) : '' }); gameStart = null; srvName = ''; setPresence('GaksMC Launcher', 'Menüde', false); });
    const proc = await launcher.launch(opts);
    if (!proc) throw new Error('Oyun başlatılamadı (Java kurulu mu?)');
    send('started', true);
    gameStart = new Date(); srvName = srv.replace(/:25565$/, '');
    gamePresence(s);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});

app.whenReady().then(() => { createWindow(); connectRpc(); setInterval(connectRpc, 30000); });
app.on('window-all-closed', () => app.quit());
