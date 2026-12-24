import { createStore } from './store.js';
import { mkBall, applyBall, endInnings, undo, deriveMatch, newLive, summary, toArr, label, OUT_TYPES } from './engine.js';
import { $, esc, when, toast, rank, statusText } from './ui.js';
const R = { scorer: 1, editor: 2, superadmin: 3 }, clone = v => JSON.parse(JSON.stringify(v));
const S = { settings: {}, info: {}, sum: {}, videos: {}, news: {}, admins: {}, act: {}, sel: '', live: null };
const X = { ex: '', w: false }; let store, me = null, unsubs = [], unLive = null, panel = 'dash';
const can = r => me && R[me.role] >= R[r];
const log = msg => store.set('activity/' + store.newId(), { t: Date.now(), by: me.email, msg });
const lines = t => [...new Set(t.split('\n').map(x => x.trim()).filter(Boolean))];
const once = p => new Promise(res => { let u, done = false; u = store.watch(p, v => { if (done) return; done = true; res(v); setTimeout(() => u && u(), 0); }); });
const ids = () => Object.keys(S.info).sort((a, b) => rank(S.sum[a]?.status) - rank(S.sum[b]?.status) || S.info[b].date - S.info[a].date);
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast('⚠ ' + (e.message || e)); console.error(e); } };

// ---------- auth ----------
$('loginForm').onsubmit = guard(async e => { e.preventDefault(); $('lErr').textContent = ''; try { await store.auth.login($('lEmail').value, $('lPass').value); } catch (er) { $('lErr').textContent = er.message; } });
$('logoutBtn').onclick = () => store.auth.logout();
function enter() {
  $('loginView').classList.add('hidden'); $('app').classList.remove('hidden');
  $('meEmail').textContent = me.email; $('meRole').textContent = me.role.toUpperCase();
  document.querySelectorAll('#snav [data-role]').forEach(b => b.classList.toggle('hidden', !can(b.dataset.role)));
  $('modeBar').innerHTML = store.mode === 'firebase' ? '<b>● Firebase connected</b> — data sab visitors ke liye shared & live hai.' : '<b>● DEMO mode</b> — data sirf is browser me hai. Sabko dikhane ke liye README ka Firebase step (B) karo.';
  $('modeBar').className = 'modebar ' + store.mode; $('demoBox').classList.toggle('hidden', store.mode !== 'demo'); $('uForm').classList.toggle('hidden', store.mode !== 'firebase' || me.role !== 'superadmin');
  const w = (p, f, o) => unsubs.push(store.watch(p, f, o));
  w('settings', v => { S.settings = v || {}; fillSettings(); renderDash(); }); w('matchInfo', v => { S.info = v || {}; ensureSel(); renderMatches(); renderDash(); renderSettingsSel(); renderControl(); });
  w('matchSum', v => { S.sum = v || {}; if (S.auto) ensureSel(); renderMatches(); renderDash(); renderControl(true); }); w('videos', v => { S.videos = v || {}; renderVideos(); renderDash(); });
  w('news', v => { S.news = v || {}; renderNews(); renderDash(); }); w('activity', v => { S.act = v || {}; renderDash(); }, { last: 40 }); w('admins', v => { S.admins = v || {}; renderAdmins(); renderDash(); });
  const need = { matches: 'editor', videos: 'editor', news: 'editor', settings: 'editor', admins: 'superadmin' }[panel]; go(need && !can(need) ? 'dash' : panel);
}
function leave(err) { unsubs.forEach(u => u && u()); unsubs = []; unLive?.(); unLive = null; $('app').classList.add('hidden'); $('loginView').classList.remove('hidden'); $('lErr').textContent = err || ''; }

// ---------- navigation ----------
function go(p) { panel = p; document.querySelectorAll('.panel').forEach(x => x.classList.toggle('hidden', x.id !== 'p-' + p)); document.querySelectorAll('#snav button').forEach(b => b.classList.toggle('on', b.dataset.p === p)); }
$('snav').onclick = e => { const b = e.target.closest('button[data-p]'); if (b) go(b.dataset.p); };

// ---------- dashboard ----------
function renderDash() {
  const st = Object.values(S.sum), n = s => st.filter(x => x.status === s).length;
  $('stats').innerHTML = [['Total matches', st.length], ['Live now', n('live') + n('break'), 'hot'], ['Upcoming', n('upcoming')], ['Completed', n('completed')], ['Videos', Object.keys(S.videos).length], ['News posts', Object.keys(S.news).length], ['Admins', Object.keys(S.admins).length || '—']]
    .map(([k, v, c]) => `<div class="stat ${c || ''}"><span>${k}</span><b>${v}</b></div>`).join('');
  $('dashMatches').innerHTML = ids().map(id => { const m = S.info[id], s = S.sum[id] || {}; return `<div class="drow"><span><b>${esc(m.t1s || m.team1)}</b> v <b>${esc(m.t2s || m.team2)}</b> <span class="muted small">${esc(s.s1 || '')} ${s.s2 ? '• ' + esc(s.s2) : ''}</span></span><span class="badge ${s.status}">${statusText(s.status)}</span></div>`; }).join('') || '<div class="empty">Koi match nahi.</div>';
  $('dashAct').innerHTML = Object.entries(S.act).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 14).map(([, a]) => `<div class="drow"><span>${esc(a.msg)}</span><span class="muted small">${esc((a.by || '').split('@')[0])} • ${when(a.t)}</span></div>`).join('') || '<div class="empty">Abhi koi activity nahi.</div>';
}

// ---------- control room ----------
function ensureSel() {
  if (S.sel && S.info[S.sel] && !S.auto) return; const n = ids()[0] || ''; if (n === S.sel && S.live) return; S.sel = n; S.auto = true; watchLive();
}
function watchLive() {
  unLive?.(); unLive = null; S.live = null; if (!S.sel) return renderControl();
  unLive = store.watch('matchLive/' + S.sel, v => { if (v) { v.innings = toArr(v.innings).map(i => ({ ...i, balls: toArr(i.balls) })); v.notes = toArr(v.notes); } S.live = v; renderControl(); });
}
const ctx = () => { const info = S.info[S.sel], L = S.live; return info && L ? { info, L, d: deriveMatch(info, L) } : null; };
const squadOf = (info, team) => toArr(team === info.team1 ? info.players1 : info.players2);
function renderControl(listOnly) {
  const sel = $('ctlSel'), opts = ids().map(id => `<option value="${esc(id)}">${esc(S.info[id].title)} [${S.sum[id]?.status || ''}]</option>`).join('');
  if (sel.innerHTML !== opts) sel.innerHTML = opts; sel.value = S.sel; if (listOnly) return;
  const c = ctx(); $('ctlBody').classList.toggle('hidden', !c);
  if (!c) { $('ctlHead').innerHTML = '<div class="empty">Pehle <b>Matches</b> me match banao.</div>'; return; }
  const { info, L, d } = c, x = d.c;
  $('ctlHead').innerHTML = `<article class="score-card"><div class="score-top"><span>${esc(info.title)} • ${info.overs} OVERS</span><span class="badge ${d.status}">${statusText(d.status)}</span></div>
   <div class="ctl-score"><b>${esc(x.team)}</b><strong>${x.runs}/${x.wkts}</strong><span>(${x.overs})</span><em>CRR ${x.crr}${d.cur === 1 ? ` • Target ${d.target} • Need ${d.need} off ${d.ballsLeft} • RRR ${d.rrr}` : ''}</em></div>
   <div class="balls">${(x.last || []).map(l => `<span class="bl ${l === 'W' || l.startsWith('W+') ? 'w' : l === '4' ? 'f' : l === '6' ? 's' : /^(Wd|Nb|B|LB)/.test(l) ? 'x' : ''}">${esc(l)}</span>`).join('')}</div>${d.result ? `<p><b>${esc(d.result)}</b></p>` : ''}</article>`;
  const f = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v || ''; };
  f('inStriker', L.striker); f('inNon', L.nonStriker); f('inBowler', L.bowler);
  const out = new Set(x.batting.filter(b => b.out).map(b => b.name));
  $('dlBat').innerHTML = squadOf(info, x.team).filter(p => !out.has(p)).map(p => `<option value="${esc(p)}">`).join('');
  $('dlBowl').innerHTML = squadOf(info, x.team === info.team1 ? info.team2 : info.team1).map(p => `<option value="${esc(p)}">`).join('');
  document.querySelectorAll('#exPad [data-x]').forEach(b => b.classList.toggle('on', b.dataset.x === 'W' ? X.w : b.dataset.x === X.ex)); $('wkBox').classList.toggle('hidden', !X.w);
  $('btnStart').textContent = d.status === 'break' ? '▶ Start 2nd innings' : d.status === 'upcoming' ? '▶ Start match' : '▶ Resume live';
  $('recent').innerHTML = '<tr><th>#</th><th>Ball</th><th>Bowler → Striker</th><th>Detail</th><th>By</th></tr>' + x.balls.slice(-12).reverse().map((b, i) => `<tr><td>${x.balls.length - i}</td><td><span class="bl ${b.w ? 'w' : ''}">${esc(label(b))}</span></td><td>${esc(b.bowler)} → ${esc(b.striker)}</td><td class="muted small">${esc(b.w ? `${b.out} ${b.w}` : b.ex || '')}</td><td class="muted small">${esc(b.by || '')}</td></tr>`).join('');
}
$('ctlSel').onchange = () => { S.sel = $('ctlSel').value; S.auto = false; watchLive(); };
const live$ = (k, v) => store.set(`matchLive/${S.sel}/${k}`, v);
$('inStriker').onchange = guard(() => live$('striker', $('inStriker').value.trim())); $('inNon').onchange = guard(() => live$('nonStriker', $('inNon').value.trim()));
$('inBowler').onchange = guard(() => { const v = $('inBowler').value.trim(); if (v && v === S.live?.lastBowler) toast('Dhyan do: ye bowler pichla over kara chuka hai'); return live$('bowler', v); });
$('btnSwap').onclick = guard(() => { const L = S.live; return store.set('matchLive/' + S.sel, { ...L, striker: L.nonStriker || '', nonStriker: L.striker || '' }); });
$('wType').innerHTML = OUT_TYPES.map(t => `<option>${t}</option>`).join(''); $('runPad').innerHTML = [0, 1, 2, 3, 4, 5, 6].map(n => `<button data-n="${n}" class="r${n}">${n}</button>`).join('');
$('exPad').onclick = e => { const b = e.target.closest('[data-x]'); if (!b) return; if (b.dataset.x === 'W') X.w = !X.w; else X.ex = X.ex === b.dataset.x ? '' : b.dataset.x; renderControl(); };
$('runPad').onclick = guard(e => { const b = e.target.closest('[data-n]'); if (b) return score(+b.dataset.n); });
async function save(live, events = []) {
  const info = S.info[S.sel]; live.updatedAt = Date.now(); live.scoredBy = me.email;
  await store.set('matchLive/' + S.sel, live); await store.set('matchSum/' + S.sel, summary(info, live));
  for (const ev of events) { await log(`${info.title}: ${ev}`); if (S.settings.autoNews !== false) await store.set('news/' + store.newId(), { title: ev.length > 70 ? ev.slice(0, 67) + '…' : ev, message: `${info.title} — ${ev}`, createdAt: Date.now(), auto: true }); }
}
async function score(n) {
  const c = ctx(); if (!c) return; const { info, L } = c;
  if (L.status === 'completed') return toast('Match complete ho chuka hai (Undo se wapas khol sakte ho)'); if (L.status === 'break' || L.status === 'upcoming') return toast('Pehle ▶ Start dabao');
  if (!L.striker || !L.nonStriker) return toast('Striker aur non-striker chuno'); if (!L.bowler) return toast('Bowler chuno');
  const w = X.w ? $('wType').value : '', ball = mkBall({ n, ex: X.ex, w, out: w ? ($('wWho').value === 'n' ? L.nonStriker : L.striker) : '', by: $('wBy').value.trim(), striker: L.striker, nonStriker: L.nonStriker, bowler: L.bowler });
  const r = applyBall(info, L, ball); X.ex = ''; X.w = false; $('wBy').value = ''; await save(r.live, r.events);
}
$('btnUndo').onclick = guard(async () => { const c = ctx(); if (c) await save(undo(c.L)); });
$('btnStart').onclick = guard(async () => { const c = ctx(); if (!c) return; const live = clone(c.L), sq = squadOf(c.info, live.innings[live.cur].team); live.status = 'live'; if (!live.striker && sq[0]) live.striker = sq[0]; if (!live.nonStriker && sq[1]) live.nonStriker = sq[1]; await save(live, c.L.status === 'upcoming' ? [`${c.info.title} shuru!`] : []); });
$('btnEndInn').onclick = guard(async () => { const c = ctx(); if (!c || !confirm('Innings khatam karein?')) return; const ev = [], live = endInnings(c.info, clone(c.L), ev); await save(live, ev); });
$('btnComplete').onclick = guard(async () => { const c = ctx(); if (!c) return; const live = clone(c.L), txt = $('resultIn').value.trim(), ev = []; if (!txt && live.cur === 1) endInnings(c.info, live, ev); else if (txt) { live.status = 'completed'; live.result = txt; live.striker = live.nonStriker = live.bowler = ''; ev.push('RESULT: ' + txt); } else return toast('Result text likho'); $('resultIn').value = ''; await save(live, ev); });
$('btnNote').onclick = guard(async () => { const t = $('noteIn').value.trim(), c = ctx(); if (!t || !c) return; const live = clone(c.L); live.notes = [...toArr(live.notes), { t: Date.now(), text: t }].slice(-20); $('noteIn').value = ''; await save(live); });
document.addEventListener('keydown', e => { if (panel !== 'control' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || e.ctrlKey || e.metaKey) return; if (/^[0-6]$/.test(e.key)) guard(score)(+e.key); else if (e.key.toLowerCase() === 'w') { X.w = !X.w; renderControl(); } else if (e.key.toLowerCase() === 'u') $('btnUndo').click(); });

// ---------- matches ----------
const dtLocal = t => { const d = new Date(t || Date.now()); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
function resetMForm() { $('mForm').reset(); $('mId').value = ''; $('mDate').value = dtLocal(); $('mSave').textContent = 'Create match'; }
$('mReset').onclick = resetMForm;
function renderMatches() {
  $('mList').innerHTML = '<tr><th>Match</th><th>Date</th><th>Status</th><th></th></tr>' + ids().map(id => { const m = S.info[id]; return `<tr><td><b>${esc(m.title)}</b><br><span class="muted small">${esc(m.team1)} v ${esc(m.team2)} • ${m.overs} ov</span></td><td class="small">${when(m.date)}</td><td><span class="badge ${S.sum[id]?.status}">${statusText(S.sum[id]?.status)}</span></td><td class="nowrap"><button class="mini" data-edit="${esc(id)}">Edit</button> <button class="mini" data-score="${esc(id)}">Score</button> <button class="mini danger-b" data-del="${esc(id)}">Delete</button></td></tr>`; }).join('');
}
$('mList').onclick = guard(async e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.score) { S.sel = b.dataset.score; S.auto = false; watchLive(); go('control'); }
  if (b.dataset.edit) { const m = S.info[b.dataset.edit]; $('mId').value = b.dataset.edit; $('mTitle').value = m.title; $('mSeries').value = m.series || ''; $('mT1').value = m.team1; $('mT1s').value = m.t1s || ''; $('mT2').value = m.team2; $('mT2s').value = m.t2s || ''; $('mOvers').value = m.overs; $('mFormat').value = m.format || ''; $('mDate').value = dtLocal(m.date); $('mVenue').value = m.venue || ''; $('mBat').value = m.batFirst || 1; $('mToss').value = m.toss || ''; $('mP1').value = toArr(m.players1).join('\n'); $('mP2').value = toArr(m.players2).join('\n'); $('mSave').textContent = 'Update match'; scrollTo({ top: 0, behavior: 'smooth' }); }
  if (b.dataset.del && confirm('Ye match aur uska poora data delete hoga. Pakka?')) { const id = b.dataset.del; await Promise.all(['matchInfo', 'matchSum', 'matchLive'].map(p => store.remove(`${p}/${id}`))); await log('Match deleted: ' + S.info[id]?.title); toast('Deleted'); if (S.sel === id) { S.sel = ''; } }
});
$('mForm').onsubmit = guard(async e => { e.preventDefault(); const id = $('mId').value || store.newId(), prev = S.info[id];
  let info = { title: $('mTitle').value.trim(), series: $('mSeries').value.trim(), team1: $('mT1').value.trim(), t1s: $('mT1s').value.trim().toUpperCase(), team2: $('mT2').value.trim(), t2s: $('mT2s').value.trim().toUpperCase(), overs: Math.min(50, Math.max(1, +$('mOvers').value || 20)), format: $('mFormat').value.trim(), date: new Date($('mDate').value).getTime() || Date.now(), venue: $('mVenue').value.trim(), batFirst: +$('mBat').value, toss: $('mToss').value.trim(), players1: lines($('mP1').value), players2: lines($('mP2').value) };
  if (info.team1.toLowerCase() === info.team2.toLowerCase()) return toast('Dono teams ke naam alag hone chahiye');
  let live = prev ? (id === S.sel ? S.live : await once('matchLive/' + id)) : null; const hasBalls = live && toArr(live.innings).some(i => toArr(i.balls).length);
  if (prev && hasBalls) { info.team1 = prev.team1; info.team2 = prev.team2; info.batFirst = prev.batFirst; toast('Balls ho chuki hain: teams aur batting order lock hai'); }
  if (!live || !hasBalls) live = newLive(info);
  await store.set('matchInfo/' + id, info); await store.set('matchLive/' + id, live); await store.set('matchSum/' + id, summary(info, live));
  await log((prev ? 'Match updated: ' : 'Match created: ') + info.title); resetMForm(); toast(prev ? 'Match updated' : 'Match created'); });

// ---------- videos / news ----------
function renderVideos() { $('vList').innerHTML = '<tr><th>Title</th><th>Link</th><th></th></tr>' + Object.entries(S.videos).sort((a, b) => b[1].createdAt - a[1].createdAt).map(([id, v]) => `<tr><td>${v.live ? '<span class="badge live">LIVE</span> ' : ''}<b>${esc(v.title)}</b></td><td class="small muted">${esc(v.url)}</td><td class="nowrap"><button class="mini" data-live="${esc(id)}">${v.live ? 'Unset live' : 'Set live'}</button> <button class="mini danger-b" data-del="${esc(id)}">Delete</button></td></tr>`).join(''); }
$('vForm').onsubmit = guard(async e => { e.preventDefault(); const url = $('vUrl').value.trim(); if (!/^https:\/\//.test(url)) return toast('https:// wala link daalo'); await store.set('videos/' + store.newId(), { title: $('vTitle').value.trim(), url, live: $('vLive').checked, createdAt: Date.now() }); await log('Video added: ' + $('vTitle').value.trim()); $('vForm').reset(); toast('Video added'); });
$('vList').onclick = guard(async e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.del && confirm('Delete?')) await store.remove('videos/' + b.dataset.del); if (b.dataset.live) await store.set(`videos/${b.dataset.live}/live`, !S.videos[b.dataset.live].live); });
function renderNews() { $('nList').innerHTML = '<tr><th>Title</th><th>Time</th><th></th></tr>' + Object.entries(S.news).sort((a, b) => b[1].createdAt - a[1].createdAt).slice(0, 60).map(([id, n]) => `<tr><td><b>${esc(n.title)}</b>${n.auto ? ' <span class="muted small">(auto)</span>' : ''}<br><span class="muted small">${esc(n.message)}</span></td><td class="small">${when(n.createdAt)}</td><td><button class="mini danger-b" data-del="${esc(id)}">Delete</button></td></tr>`).join(''); }
$('nForm').onsubmit = guard(async e => { e.preventDefault(); await store.set('news/' + store.newId(), { title: $('nTitle').value.trim(), message: $('nMsg').value.trim(), createdAt: Date.now() }); await log('News: ' + $('nTitle').value.trim()); $('nForm').reset(); toast('Published'); });
$('nList').onclick = guard(async e => { const b = e.target.closest('[data-del]'); if (b && confirm('Delete?')) await store.remove('news/' + b.dataset.del); });

// ---------- settings ----------
const SF = { sName: 'siteName', sTag: 'tagline', sBanner: 'banner', sAbout: 'about', sMail: 'contactEmail', sPhone: 'contactPhone', sYt: 'youtube', sIg: 'instagram', sWa: 'whatsapp' };
function renderSettingsSel() { const f = $('sFeat'), cur = S.settings.featured || ''; f.innerHTML = '<option value="">Auto (jo live ho)</option>' + ids().map(id => `<option value="${esc(id)}">${esc(S.info[id].title)}</option>`).join(''); f.value = cur; }
function fillSettings() { if ($('sForm').contains(document.activeElement)) return; Object.entries(SF).forEach(([id, k]) => $(id).value = S.settings[k] || ''); $('sBannerOn').checked = !!S.settings.bannerOn; $('sAuto').checked = S.settings.autoNews !== false; renderSettingsSel(); }
$('sForm').onsubmit = guard(async e => { e.preventDefault(); const s = { ...S.settings, featured: $('sFeat').value, bannerOn: $('sBannerOn').checked, autoNews: $('sAuto').checked }; Object.entries(SF).forEach(([id, k]) => s[k] = $(id).value.trim()); await store.set('settings', s); await log('Settings updated'); toast('Settings saved'); });
$('resetDemo').onclick = () => confirm('Demo data reset karein?') && store.resetDemo();

// ---------- admins ----------
function renderAdmins() { $('aList').innerHTML = '<tr><th>Email</th><th>Role</th><th></th></tr>' + Object.entries(S.admins).map(([uid, a]) => `<tr><td><b>${esc(a.email)}</b>${uid === me?.uid ? ' <span class="muted small">(aap)</span>' : ''}</td><td>${esc(a.role)}</td><td>${uid === me?.uid ? '' : `<button class="mini danger-b" data-del="${esc(uid)}">Remove access</button>`}</td></tr>`).join(''); }
$('aForm').onsubmit = guard(async e => { e.preventDefault(); await store.createAdmin($('aEmail').value, $('aPass').value, $('aRole').value); await log(`Admin created: ${$('aEmail').value} (${$('aRole').value})`); $('aForm').reset(); toast('Admin created'); });
$('uForm').onsubmit = guard(async e => { e.preventDefault(); const uid = $('uUid').value.trim(); if (!uid) return; await store.set('admins/' + uid, { email: $('uEmail').value.trim().toLowerCase(), role: $('uRole').value, createdAt: Date.now() }); $('uForm').reset(); toast('Access diya'); });
$('aList').onclick = guard(async e => { const b = e.target.closest('[data-del]'); if (b && confirm('Is admin ka access hatana hai?')) { await store.removeAdmin(b.dataset.del); await log('Admin access removed'); } });

// ---------- boot ----------
(async () => {
  store = await createStore();
  if (store.mode === 'demo') $('lHint').innerHTML = '<b>DEMO login</b> — admin@demo.com / demo123 (superadmin) • scorer@demo.com / score123 (scorer)';
  store.auth.onChange((u, err) => { me = u; u ? enter() : leave(err); });
  resetMForm();
})();
