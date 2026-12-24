// Data layer: Firebase (shared, production) ya Demo (localStorage). Dono ka interface ek jaisa hai.
import { firebaseConfig } from './config.js';
import { seedData } from './seed.js';
export const READY = !String(firebaseConfig.apiKey).startsWith('PASTE') && firebaseConfig.projectId !== 'YOUR_PROJECT';
const clone = v => v === undefined ? null : JSON.parse(JSON.stringify(v));
const parts = p => p.split('/').filter(Boolean);
const getP = (o, p) => parts(p).reduce((a, k) => a == null ? undefined : a[k], o);
function setP(o, p, v) { const k = parts(p); let a = o; k.slice(0, -1).forEach(x => a = a[x] ?? (a[x] = {})); v == null ? delete a[k.at(-1)] : a[k.at(-1)] = v; }
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
const lastN = (v, n) => { if (!n || !v) return v; const k = Object.keys(v).sort().slice(-n), o = {}; k.forEach(x => o[x] = v[x]); return o; };

function localStore() {
  const K = 'bl.data.v1', S = 'bl.sess.v1', subs = [], authCbs = [];
  let D; try { D = JSON.parse(localStorage.getItem(K)); } catch { D = null; }
  const persist = () => localStorage.setItem(K, JSON.stringify(D));
  const emit = () => subs.forEach(s => s.cb(clone(lastN(getP(D, s.path), s.last))));
  if (!D) { D = seedData(); persist(); }
  const boot = (async () => { if (!D.admins || !Object.keys(D.admins).length) { D.admins = { u1: { email: 'admin@demo.com', role: 'superadmin', hash: await sha('demo123') }, u2: { email: 'scorer@demo.com', role: 'scorer', hash: await sha('score123') } }; persist(); } })();
  addEventListener('storage', e => { if (e.key === K) { try { D = JSON.parse(e.newValue); emit(); } catch { } } });
  const sess = () => { const u = sessionStorage.getItem(S); return u && D.admins?.[u] ? { uid: u, email: D.admins[u].email, role: D.admins[u].role } : null; };
  const store = {
    mode: 'demo', me: null, rid,
    watch(path, cb, o = {}) { const s = { path, cb, last: o.last }; subs.push(s); cb(clone(lastN(getP(D, path), o.last))); return () => subs.splice(subs.indexOf(s), 1); },
    async set(path, v) { setP(D, path, clone(v)); persist(); emit(); },
    async remove(path) { setP(D, path, null); persist(); emit(); },
    newId: () => rid(),
    resetDemo() { localStorage.removeItem(K); location.reload(); },
    auth: {
      onChange(cb) { authCbs.push(cb); boot.then(() => { store.me = sess(); cb(store.me); }); },
      async login(email, pw) { await boot; const h = await sha(pw), e = Object.entries(D.admins).find(([, a]) => a.email === email.trim().toLowerCase() && a.hash === h); if (!e) throw new Error('Galat email ya password (demo: admin@demo.com / demo123)'); sessionStorage.setItem(S, e[0]); store.me = sess(); authCbs.forEach(c => c(store.me)); },
      async logout() { sessionStorage.removeItem(S); store.me = null; authCbs.forEach(c => c(null)); }
    },
    async createAdmin(email, pw, role) { const id = 'u' + rid(); D.admins[id] = { email: email.trim().toLowerCase(), role, hash: await sha(pw), createdAt: Date.now() }; persist(); emit(); },
    async removeAdmin(uid) { delete D.admins[uid]; persist(); emit(); }
  };
  return store;
}

async function fbStore() {
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [F, A, R] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-database.js')]);
  const app = F.initializeApp(firebaseConfig), auth = A.getAuth(app), db = R.getDatabase(app), authCbs = []; let ready = false;
  const store = {
    mode: 'firebase', me: null, rid,
    watch(path, cb, o = {}) { const q = o.last ? R.query(R.ref(db, path), R.limitToLast(o.last)) : R.ref(db, path); return R.onValue(q, s => cb(s.val()), e => { console.warn(path, e.message); cb(null); }); },
    set: (path, v) => R.set(R.ref(db, path), v), remove: path => R.remove(R.ref(db, path)),
    newId: () => R.push(R.ref(db, 'ids')).key,
    auth: {
      onChange(cb) { authCbs.push(cb); if (ready) cb(store.me, store.err); },
      login: (e, p) => A.signInWithEmailAndPassword(auth, e.trim(), p).then(() => { }),
      logout: () => A.signOut(auth)
    },
    async createAdmin(email, pw, role) { // secondary app: current superadmin session logout nahi hota
      const sec = F.initializeApp(firebaseConfig, 'sec' + Date.now()), sa = A.getAuth(sec);
      try { const c = await A.createUserWithEmailAndPassword(sa, email.trim(), pw); await R.set(R.ref(db, 'admins/' + c.user.uid), { email: email.trim().toLowerCase(), role, createdAt: Date.now() }); await A.signOut(sa); } finally { await F.deleteApp(sec); }
    },
    removeAdmin: uid => R.remove(R.ref(db, 'admins/' + uid))
  };
  A.onAuthStateChanged(auth, async u => {
    const fire = (m, e) => { ready = true; store.me = m; store.err = e; authCbs.forEach(c => c(m, e)); };
    if (!u) return fire(null);
    try { const r = (await R.get(R.ref(db, 'admins/' + u.uid))).val(); if (!r) { await A.signOut(auth); return fire(null, 'Is account ko admin access nahi mila. Superadmin se admins/UID add karwao.'); } fire({ uid: u.uid, email: u.email, role: r.role }); }
    catch (e) { fire(null, e.message); }
  });
  return store;
}
export const createStore = () => READY ? fbStore() : Promise.resolve(localStore());
