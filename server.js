// برنامج تواصل v1 — سيرفر Node من غير مكتبات خارجية
// تسجيل/دخول آمن (scrypt)، محادثات خاصة، جروبات، ورسائل فورية عبر SSE.
// التشغيل: node server.js  ثم افتح http://localhost:3000

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA = process.env.DATA_FILE || (process.env.VERCEL ? '/tmp/tawasul-data.json' : path.join(__dirname, 'data.json'));

function load() {
  try { return JSON.parse(fs.readFileSync(DATA, 'utf8')); }
  catch { return { users: {}, rooms: {}, messages: [], sessions: {} }; }
}
let db = load();
db.sessions = db.sessions || {};
db.reads = db.reads || {}; // user -> {chatKey: lastReadAt}

// ===== قاعدة بيانات دائمة على Supabase (جدول kv واحد) =====
// عند وجود SUPABASE_URL وSUPABASE_SERVICE_KEY تُحفظ البيانات في Supabase
// وتُسترجع عند بدء التشغيل، بدل ملف /tmp المؤقت على Vercel.
const SB_URL = process.env.SUPABASE_URL || '';
const SB_KEY = process.env.SUPABASE_SERVICE_KEY || '';
let saveTimer = null;
async function sbLoad() {
  if (!SB_URL || !SB_KEY) return;
  try {
    const r = await fetch(`${SB_URL}/rest/v1/kv?id=eq.main&select=data`, {
      headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY },
    });
    const rows = await r.json();
    if (Array.isArray(rows) && rows[0]?.data) {
      db = rows[0].data;
      db.users = db.users || {}; db.rooms = db.rooms || {};
      db.messages = db.messages || []; db.sessions = db.sessions || {}; db.reads = db.reads || {};
db.reads = db.reads || {}; // user -> {chatKey: lastReadAt}
      console.log('✅ اتحمّلت البيانات من Supabase');
    }
  } catch (e) { console.error('Supabase load failed:', e.message); }
}
async function sbSave() {
  if (!SB_URL || !SB_KEY) return;
  try {
    await fetch(`${SB_URL}/rest/v1/kv`, {
      method: 'POST',
      headers: {
        apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({ id: 'main', data: db }),
    });
  } catch (e) { console.error('Supabase save failed:', e.message); }
}
function save() {
  try { fs.writeFileSync(DATA, JSON.stringify(db, null, 2)); } catch {}
  if (SB_URL && SB_KEY) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(sbSave, 400);
  }
}
sbLoad();

const sessions = { // token -> username، محفوظة داخل قاعدة البيانات
  get: t => db.sessions[t] || null,
  set: (t, u) => { db.sessions[t] = u; save(); },
};
const clients = new Set();  // SSE connections {res, username}
const otps = new Map();     // phone -> {hash, expires, tries}

function normalizePhone(p) {
  let d = String(p || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+20')) d = '0' + d.slice(3);
  if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
  return d;
}
const validPhone = p => /^01[0-9]{9}$/.test(p);

function hashPass(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}
function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise(resolve => {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch { resolve({}); } });
  });
}
function auth(req) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  return sessions.get(token) || null;
}
function broadcast(event) {
  const line = `data: ${JSON.stringify(event)}\n\n`;
  for (const c of clients) {
    // الرسالة الخاصة توصل لطرفيها بس، ورسالة الجروب توصل لأعضائه
    if (event.type === 'message' || event.type === 'typing') {
      const m = event.type === 'message' ? event.message : event;
      const room = db.rooms[m.room];
      const allowed = room ? room.members.includes(c.username)
        : (m.from === c.username || m.to === c.username);
      if (!allowed) continue;
    }
    c.res.write(line);
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  // الصفحة الرئيسية
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')));
  }

  // تسجيل حساب جديد
  if (req.method === 'POST' && url.pathname === '/api/register') {
    const { username, password } = await readBody(req);
    if (!username || !password || password.length < 6)
      return sendJson(res, 400, { error: 'اسم مستخدم وكلمة سر 6 حروف على الأقل' });
    if (db.users[username]) return sendJson(res, 400, { error: 'اسم المستخدم موجود أصلًا' });
    const salt = crypto.randomBytes(16).toString('hex');
    db.users[username] = { salt, hash: hashPass(password, salt), created: Date.now() };
    save();
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, username);
    broadcast({ type: 'users' });
    return sendJson(res, 200, { token, username });
  }

  // تسجيل دخول
  if (req.method === 'POST' && url.pathname === '/api/login') {
    const { username, password } = await readBody(req);
    const user = db.users[username];
    if (!user || hashPass(password || '', user.salt) !== user.hash)
      return sendJson(res, 401, { error: 'اسم المستخدم أو كلمة السر غلط' });
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, username);
    return sendJson(res, 200, { token, username });
  }

  
// ===== إرسال SMS حقيقي عبر Twilio عند ضبط المتغيرات =====
// TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM (+1...)
// بدونها يرجع وضع التجربة (devCode) لو ALLOW_DEV_CODE=1.
async function sendSms(phone, code) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const tok = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  if (!sid || !tok || !from) return false;
  try {
    const body = new URLSearchParams({
      To: '+20' + phone.slice(1),
      From: from,
      Body: `كود تحقق تواصل: ${code}`,
    });
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    if (!r.ok) console.error('Twilio error:', r.status, await r.text());
    return r.ok;
  } catch (e) { console.error('Twilio failed:', e.message); return false; }
}

  // طلب كود تحقق على رقم الموبايل
  if (req.method === 'POST' && url.pathname === '/api/phone/request') {
    const { phone } = await readBody(req);
    const p = normalizePhone(phone);
    if (!validPhone(p)) return sendJson(res, 400, { error: 'اكتب رقم موبايل مصري صحيح من 11 رقم' });
    const code = String(crypto.randomInt(100000, 1000000));
    otps.set(p, {
      hash: crypto.createHash('sha256').update(code).digest('hex'),
      expires: Date.now() + 5 * 60 * 1000,
      tries: 0,
    });
    const sent = await sendSms(p, code);
    console.log(`📱 كود تحقق ${p}: ${code}${sent ? ' (اتبعت SMS)' : ''}`);
    const showDev = !sent && (process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEV_CODE === '1');
    return sendJson(res, 200, { ok: true, sms: sent, devCode: showDev ? code : undefined });
  }

  // تأكيد الكود وتسجيل الدخول برقم الموبايل
  if (req.method === 'POST' && url.pathname === '/api/phone/verify') {
    const { phone, code, name } = await readBody(req);
    const p = normalizePhone(phone);
    const rec = otps.get(p);
    if (!rec || rec.expires < Date.now())
      return sendJson(res, 400, { error: 'الكود انتهى، اطلب كود جديد' });
    if (++rec.tries > 5) { otps.delete(p); return sendJson(res, 429, { error: 'محاولات كتير، اطلب كود جديد' }); }
    const hash = crypto.createHash('sha256').update(String(code || '')).digest('hex');
    if (hash !== rec.hash) return sendJson(res, 401, { error: 'الكود غلط' });
    otps.delete(p);
    if (!db.users[p]) {
      db.users[p] = { name: (name || '').trim() || p, phone: p, created: Date.now() };
      save();
      broadcast({ type: 'users' });
    } else if (name?.trim()) {
      db.users[p].name = name.trim();
      save();
    }
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, p);
    return sendJson(res, 200, { token, username: p, name: db.users[p].name });
  }

  // كل اللي جاي محتاج دخول
  const me = auth(req) || sessions.get(url.searchParams.get('token') || '');
  if (url.pathname.startsWith('/api/') && !me)
    return sendJson(res, 401, { error: 'سجل دخول الأول' });

  // قائمة المستخدمين والجروبات
  if (req.method === 'GET' && url.pathname === '/api/state') {
    const online = new Set([...clients].map(c => c.username));
    const myReads = db.reads[me] || {};
    const meta = (key, filter) => {
      const msgs = db.messages.filter(filter);
      const last = msgs[msgs.length - 1] || null;
      const unread = msgs.filter(m => m.from !== me && m.at > (myReads[key] || 0)).length;
      return { last: last ? { text: last.text, at: last.at, from: last.from } : null, unread };
    };
    return sendJson(res, 200, {
      me,
      users: Object.keys(db.users).filter(u => u !== me)
        .map(u => ({
          id: u, name: db.users[u].name || u, online: online.has(u),
          ...meta('u:' + u, m => !m.room && ((m.from === me && m.to === u) || (m.from === u && m.to === me))),
        })),
      rooms: Object.values(db.rooms).map(r => ({
        name: r.name, members: r.members,
        ...meta('r:' + r.name, m => m.room === r.name),
      })),
    });
  }

  // إنشاء جروب
  if (req.method === 'POST' && url.pathname === '/api/rooms') {
    const { name } = await readBody(req);
    if (!name) return sendJson(res, 400, { error: 'اكتب اسم الجروب' });
    if (db.rooms[name]) return sendJson(res, 400, { error: 'الجروب موجود أصلًا' });
    db.rooms[name] = { name, members: [me], owner: me };
    save();
    broadcast({ type: 'users' });
    return sendJson(res, 200, { ok: true });
  }

  // الانضمام لجروب
  if (req.method === 'POST' && url.pathname === '/api/rooms/join') {
    const { name } = await readBody(req);
    const room = db.rooms[name];
    if (!room) return sendJson(res, 404, { error: 'الجروب مش موجود' });
    if (!room.members.includes(me)) room.members.push(me);
    save();
    broadcast({ type: 'users' });
    return sendJson(res, 200, { ok: true });
  }

  // تاريخ محادثة: ?with=username أو ?room=name
  if (req.method === 'GET' && url.pathname === '/api/history') {
    const withUser = url.searchParams.get('with');
    const room = url.searchParams.get('room');
    let list = [];
    if (room) {
      if (!db.rooms[room]?.members.includes(me)) return sendJson(res, 403, { error: 'مش عضو في الجروب' });
      list = db.messages.filter(m => m.room === room);
    } else if (withUser) {
      list = db.messages.filter(m =>
        (m.from === me && m.to === withUser) || (m.from === withUser && m.to === me));
    }
    db.reads[me] = db.reads[me] || {};
    db.reads[me][room ? 'r:' + room : 'u:' + withUser] = Date.now();
    save();
    return sendJson(res, 200, { messages: list.slice(-100) });
  }

  // إرسال رسالة
  if (req.method === 'POST' && url.pathname === '/api/send') {
    const { to, room, text } = await readBody(req);
    if (!text?.trim()) return sendJson(res, 400, { error: 'اكتب رسالة' });
    if (room && !db.rooms[room]?.members.includes(me))
      return sendJson(res, 403, { error: 'مش عضو في الجروب' });
    if (to && !db.users[to]) return sendJson(res, 404, { error: 'المستخدم مش موجود' });
    const message = {
      id: crypto.randomBytes(8).toString('hex'),
      from: me, to: to || null, room: room || null,
      text: text.trim(), at: Date.now(),
    };
    db.messages.push(message);
    save();
    broadcast({ type: 'message', message });
    return sendJson(res, 200, { ok: true, message });
  }


  // مؤشر الكتابة
  if (req.method === 'POST' && url.pathname === '/api/typing') {
    const { to, room } = await readBody(req);
    broadcast({ type: 'typing', from: me, to: to || null, room: room || null });
    return sendJson(res, 200, { ok: true });
  }

  // قناة الرسائل الفورية SSE
  if (req.method === 'GET' && url.pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write('data: {"type":"hello"}\n\n');
    const client = { res, username: me };
    clients.add(client);
    broadcast({ type: 'users' });
    req.on('close', () => { clients.delete(client); broadcast({ type: 'users' }); });
    return;
  }

  sendJson(res, 404, { error: 'مش موجود' });
});

server.listen(PORT, () => console.log(`برنامج التواصل شغال على http://localhost:${PORT}`));
