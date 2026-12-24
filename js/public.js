import { createStore } from './store.js';
import { deriveMatch, toArr } from './engine.js';
import { $, esc, when, ytId, balls, sr, rank, statusText } from './ui.js';
const S = { settings: {}, info: {}, sum: {}, videos: {}, news: {}, sel: null, live: null, tab: 'comm', inn: null, vid: null, auto: true };
let store, unLive = null, overlayEventTimer = null, lastOverlayEvent = '';
const order = () => Object.keys(S.info).sort((a, b) => rank(S.sum[a]?.status) - rank(S.sum[b]?.status) || (rank(S.sum[a]?.status) === 2 ? S.info[b].date - S.info[a].date : S.info[a].date - S.info[b].date));

function pick(force) {
  const ids = order(); if (!ids.length) { S.sel = null; return; }
  if (!force && S.sel && S.info[S.sel] && !S.auto) return;
  if (force) S.auto = false;
  const next = (S.settings.featured && S.info[S.settings.featured] && S.settings.featured) || ids.find(i => S.sum[i]?.status === 'live') || ids[0];
  if (next === S.sel) return; S.sel = next; S.inn = null; S.live = null; unLive?.(); unLive = store.watch('matchLive/' + next, v => { S.live = v; renderMatch(); renderVideos(); showOverlayEvent(); });
}
function renderStatic() {
  const s = S.settings, name = s.siteName || 'Boundary Live', [a, ...b] = name.split(' ');
  document.title = `${name} — Live Cricket Score`;
  $('brandName').innerHTML = `${esc(a.toUpperCase())}<span class="muted">${esc(b.join(' ').toUpperCase())}</span>`; $('footBrand').innerHTML = $('brandName').innerHTML;
  if (s.tagline) { const w = s.tagline.split('. '); $('tagline').innerHTML = w.length > 1 ? `${esc(w[0])}.<br><span>${esc(w.slice(1).join('. '))}</span>` : esc(s.tagline); }
  $('banner').classList.toggle('hidden', !(s.bannerOn && s.banner)); $('banner').textContent = s.banner || '';
  $('aboutText').textContent = s.about || '';
  const c = [s.contactEmail && `<a href="mailto:${esc(s.contactEmail)}">${esc(s.contactEmail)}</a>`, s.contactPhone && esc(s.contactPhone), s.youtube && `<a href="${esc(s.youtube)}" rel="noopener">YouTube</a>`, s.instagram && `<a href="${esc(s.instagram)}" rel="noopener">Instagram</a>`, s.whatsapp && `<a href="${esc(s.whatsapp)}" rel="noopener">WhatsApp</a>`].filter(Boolean);
  $('contactText').innerHTML = c.join(' • ');
}
const sc = (i, d) => { const x = d.innings[i]; return x && (x.legal || (d.status !== 'upcoming' && i <= d.cur)) ? `${x.runs}/${x.wkts}` : '—'; };
function renderChips() {
  $('chips').innerHTML = order().map(id => { const m = S.info[id], st = S.sum[id]?.status; return `<button class="chip ${id === S.sel ? 'on' : ''}" data-id="${esc(id)}">${st === 'live' ? '<i class="live-dot"></i>' : ''}${esc(m.t1s || m.team1)} v ${esc(m.t2s || m.team2)}</button>`; }).join('');
}
function renderHero(d) {
  if (!d) return;
  $('heroStatus').textContent = `${d.info.t1s || d.info.team1} v ${d.info.t2s || d.info.team2} • ${statusText(d.status)}`;
  $('heroSub').textContent = d.status === 'upcoming' ? when(d.info.date) : d.result || `${d.c.team} ${d.c.runs}/${d.c.wkts} (${d.c.overs})`;
  $('matchStatus').textContent = '● ' + statusText(d.status);
}
function summaryLine(d) {
  if (d.status === 'completed') return d.result; if (d.status === 'upcoming') return `Starts ${when(d.info.date)}`;
  if (d.status === 'break') return `Innings break — target ${d.innings[0].runs + 1} (${d.info.team1 === d.innings[1].team ? d.info.team1 : d.innings[1].team} to chase)`;
  if (d.cur === 1) return `${d.c.team} need ${d.need} run${d.need === 1 ? '' : 's'} from ${d.ballsLeft} ball${d.ballsLeft === 1 ? '' : 's'}`;
  return d.info.toss || `${d.c.team} batting`;
}
function renderMatch() {
  const info = S.info[S.sel]; if (!info) { $('matchBox').innerHTML = '<div class="empty">Abhi koi match nahi hai. Admin panel se match add karo.</div>'; return; }
  if (!S.live) { $('matchBox').innerHTML = '<div class="empty">Loading match…</div>'; return; }
  const d = deriveMatch(info, S.live); renderHero(d); renderChips();
  const team = i => { const x = d.innings[i], t = x?.team || (i ? info.team2 : info.team1), short = t === info.team1 ? info.t1s : info.t2s;
    return `<div class="team"><div class="team-badge ${t === info.team1 ? '' : 'alt'}">${esc((short || t).slice(0, 4).toUpperCase())}</div><div><h3>${i === d.cur && d.status === 'live' ? '🏏 ' : ''}${esc(t)}</h3><small>${x && sc(i, d) !== '—' ? x.overs + ' Overs' : i ? 'Yet to bat' : ''}</small></div><strong>${sc(i, d)}</strong></div>`; };
  const c = d.c || {}, nowBat = d.status === 'live' ? [S.live.striker, S.live.nonStriker].filter(Boolean) : [];
  const stat = n => c.batting?.find(b => b.name === n) || { runs: 0, balls: 0 }, bw = S.live.bowler && c.bowling?.find(b => b.name === S.live.bowler);
  const nowHtml = d.status === 'live' && (nowBat.length || S.live.bowler) ? `<div class="now"><div class="mini-card"><span>BATTING</span>${nowBat.map((n, i) => `<div class="prow"><b>${esc(n)}${i === 0 ? ' *' : ''}</b><em>${stat(n).runs} (${stat(n).balls})</em></div>`).join('')}</div>
    <div class="mini-card"><span>BOWLING</span>${S.live.bowler ? `<div class="prow"><b>${esc(S.live.bowler)}</b><em>${bw ? `${bw.wkts}-${bw.runs} (${Math.floor(bw.balls / 6)}.${bw.balls % 6})` : '0-0'}</em></div>` : '<div class="muted small">Naya bowler aa raha hai…</div>'}<div class="balls">${balls(c.thisOver)}</div></div></div>` : '';
  $('matchBox').innerHTML = `<article class="score-card"><div class="score-top"><span>${esc((info.series || '').toUpperCase())} • ${esc(info.format || '')} • ${info.overs} OVERS</span><span>${esc(statusText(d.status))}</span></div>
    <div class="teams">${team(0)}<div class="versus">VS</div>${team(1)}</div>
    <div class="score-bottom"><p>${esc(summaryLine(d))}</p><span>${S.live.updatedAt ? 'Updated ' + when(S.live.updatedAt) : ''}</span></div></article>
    <div class="score-details four"><div class="mini-card"><span>Run rate</span><strong>${c.crr ?? '—'}</strong></div>
    <div class="mini-card"><span>${d.cur === 1 ? 'Target • RRR' : 'Overs'}</span><strong>${d.cur === 1 ? `${d.target} • ${d.rrr}` : `${c.overs || '0.0'}/${info.overs}`}</strong></div>
    <div class="mini-card"><span>Extras</span><strong>${c.extrasTotal ?? 0}</strong></div><div class="mini-card"><span>Venue</span><strong class="sm">${esc(info.venue || '—')}</strong></div></div>${nowHtml}
    <div class="tabs"><button class="tab ${S.tab === 'comm' ? 'active' : ''}" data-t="comm">Commentary</button><button class="tab ${S.tab === 'card' ? 'active' : ''}" data-t="card">Scorecard</button><button class="tab ${S.tab === 'info' ? 'active' : ''}" data-t="info">Match info</button></div>
    <div id="tabBody">${tabBody(d)}</div>`;
}
function tabBody(d) {
  if (S.tab === 'comm') { const notes = toArr(S.live.notes).slice().reverse(), all = d.innings.map((x, k) => ({ k, x })).reverse().flatMap(({ k, x }) => x.commentary.slice(0, 80).map(cm => ({ ...cm, k })));
    return `<div class="comm">${notes.map(n => `<div class="cm note"><b>UPDATE</b><p>${esc(n.text)}</p></div>`).join('')}${all.slice(0, 60).map(cm => `<div class="cm ${cm.kind}"><b>${cm.k + 1}• ${cm.ball}</b><p>${esc(cm.text)}</p><em>${cm.score}</em></div>`).join('') || '<div class="empty">Match shuru hone par commentary yahan dikhegi.</div>'}</div>`; }
  if (S.tab === 'info') { const i = d.info, sq = a => toArr(a).map(esc).join(', ') || '—'; return `<div class="commentary-card info"><p><b>Series:</b> ${esc(i.series || '—')}</p><p><b>Venue:</b> ${esc(i.venue || '—')}</p><p><b>Date:</b> ${when(i.date) || '—'}</p><p><b>Format:</b> ${esc(i.format || '')} • ${i.overs} overs</p><p><b>Toss:</b> ${esc(i.toss || '—')}</p><p><b>${esc(i.team1)}:</b> ${sq(i.players1)}</p><p><b>${esc(i.team2)}:</b> ${sq(i.players2)}</p></div>`; }
  const k = S.inn ?? d.cur, x = d.innings[k]; if (!x) return '<div class="empty">Scorecard abhi available nahi.</div>';
  return `<div class="tabs sub">${d.innings.map((y, j) => `<button class="tab ${j === k ? 'active' : ''}" data-i="${j}">${esc(y.team)} ${sc(j, d)}</button>`).join('')}</div>
  <div class="tscroll"><table class="tbl"><tr><th>Batter</th><th></th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr>${x.batting.map(b => `<tr><td><b>${esc(b.name)}</b></td><td class="muted">${esc(b.out || 'not out')}</td><td><b>${b.runs}</b></td><td>${b.balls}</td><td>${b.fours}</td><td>${b.sixes}</td><td>${sr(b.runs, b.balls)}</td></tr>`).join('')}
  <tr><td>Extras</td><td class="muted">wd ${x.extras.wd}, nb ${x.extras.nb}, b ${x.extras.bye}, lb ${x.extras.lb}</td><td colspan="5"><b>${x.extrasTotal}</b></td></tr><tr class="tot"><td>Total</td><td class="muted">${x.overs} overs</td><td colspan="5"><b>${x.runs}/${x.wkts}</b> (RR ${x.crr})</td></tr></table></div>
  ${x.yetToBat.length ? `<p class="small muted"><b>Yet to bat:</b> ${x.yetToBat.map(esc).join(', ')}</p>` : ''}
  ${x.fow.length ? `<p class="small muted"><b>Fall of wickets:</b> ${x.fow.map(f => `${f.score}/${f.wkts} (${esc(f.name)}, ${f.over})`).join(' • ')}</p>` : ''}
  <div class="tscroll"><table class="tbl"><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Econ</th><th>Wd</th><th>Nb</th></tr>${x.bowling.map(b => `<tr><td><b>${esc(b.name)}</b></td><td>${Math.floor(b.balls / 6)}.${b.balls % 6}</td><td>${b.maidens}</td><td>${b.runs}</td><td><b>${b.wkts}</b></td><td>${b.balls ? (b.runs * 6 / b.balls).toFixed(2) : '0.00'}</td><td>${b.wd}</td><td>${b.nb}</td></tr>`).join('')}</table></div>`;
}
function renderGrid() {
  $('matchGrid').innerHTML = order().map(id => { const m = S.info[id], s = S.sum[id] || {}, st = s.status || 'upcoming';
    return `<article class="mcard" data-id="${esc(id)}"><div class="row"><span class="badge ${st}">${statusText(st)}</span><span class="muted small">${esc(m.format || '')}</span></div>
    <div class="mrow"><span>${esc(m.team1)}</span><b>${esc(st === 'upcoming' ? '' : (s.t1 === m.team1 ? s.s1 : s.s2) || '')}</b></div><div class="mrow"><span>${esc(m.team2)}</span><b>${esc(st === 'upcoming' ? '' : (s.t1 === m.team2 ? s.s1 : s.s2) || '')}</b></div>
    <p class="small ${st === 'completed' ? 'res' : 'muted'}">${esc(st === 'completed' ? s.result : st === 'upcoming' ? when(m.date) : st === 'break' ? 'Innings break' : 'Live now')}</p><p class="muted small">${esc(m.venue || '')}</p></article>`; }).join('') || '<div class="empty">Koi match nahi.</div>';
}
function overlayMarkup() {
  const info = S.info[S.sel], live = S.live;
  if (!info || !live) return `<div class="bl-overlay-score"><b>BOUNDARY LIVE</b><span>स्कोर उपलब्ध होने पर यहाँ दिखेगा</span></div>`;
  const d = deriveMatch(info, live), c = d.c || {};
  const bats = [live.striker, live.nonStriker].filter(Boolean);
  const stat = n => c.batting?.find(x => x.name === n) || {runs:0,balls:0};
  const bw = live.bowler && c.bowling?.find(x => x.name === live.bowler);
  const last = (c.thisOver || []).slice(-6).join('  ·  ') || '—';
  return `<div class="bl-overlay-score">
    <div class="bl-ov-top"><span><i class="live-dot"></i> LIVE SCORE</span><b>${esc(info.t1s || info.team1)} vs ${esc(info.t2s || info.team2)}</b></div>
    <div class="bl-ov-main"><strong>${esc(c.team || '')} ${c.runs ?? 0}/${c.wkts ?? 0}</strong><span>${esc(c.overs || '0.0')} OV · RR ${esc(c.crr ?? '0.00')}</span></div>
    <div class="bl-ov-details"><span>${bats.map((n,i)=>`${i===0?'▶ ':''}${esc(n)} ${stat(n).runs}* (${stat(n).balls})`).join('  ·  ') || 'Batters —'}</span><span>${live.bowler ? `Bowler: ${esc(live.bowler)} ${bw ? `${bw.wkts}/${bw.runs}` : ''}` : ''}</span></div>
    <div class="bl-ov-balls"><b>LAST BALLS</b> ${esc(last)}</div>
  </div><div class="bl-event-banner hidden" id="blEventBanner"></div>`;
}
function renderVideos() {
  const v = Object.entries(S.videos || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => (b.live ? 1 : 0) - (a.live ? 1 : 0) || b.createdAt - a.createdAt), cur = v.find(x => x.id === S.vid) || v[0];
  const yid = cur && ytId(cur.url);
  $('videoFrame').innerHTML = yid ? `<div class="bl-video-stage"><iframe src="https://www.youtube-nocookie.com/embed/${yid}?rel=0" title="${esc(cur.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share" allowfullscreen loading="lazy"></iframe>${overlayMarkup()}</div>` :
    `<div class="video-placeholder"><div class="play">▶</div><h3>${cur ? esc(cur.title) : 'Live stream will appear here'}</h3><p>${cur ? `<a href="${esc(cur.url)}" rel="noopener" target="_blank">Video kholo ↗</a>` : 'Admin YouTube Live ya video link add karega.'}</p></div>`;
  $('videoList').innerHTML = v.length > 1 ? v.map(x => { const i = ytId(x.url); return `<button class="vcard ${cur && x.id === cur.id ? 'on' : ''}" data-v="${esc(x.id)}">${i ? `<img loading="lazy" alt="" src="https://i.ytimg.com/vi/${i}/mqdefault.jpg">` : ''}<span>${x.live ? '<i class="live-dot"></i>LIVE • ' : ''}${esc(x.title)}</span></button>`; }).join('') : '';
}
function showOverlayEvent() {
  const info = S.info[S.sel], live = S.live;
  if (!info || !live) return;
  const d = deriveMatch(info, live), comm = d.innings.flatMap(x => x.commentary || []).slice(-1)[0];
  if (!comm || !comm.kind) return;
  const sig = `${S.sel}:${comm.ball}:${comm.score}:${comm.text}`;
  if (sig === lastOverlayEvent) return;
  lastOverlayEvent = sig;
  const banner = document.getElementById('blEventBanner');
  if (!banner) return;
  const label = comm.kind === 'w' ? 'WICKET!' : comm.kind === 's' ? 'SIX!' : comm.kind === 'f' ? 'FOUR!' : '';
  if (!label) return;
  banner.textContent = `${label}  •  ${comm.score}  •  ${comm.text}`;
  banner.classList.remove('hidden');
  banner.classList.add('show');
  clearTimeout(overlayEventTimer);
  overlayEventTimer = setTimeout(() => { banner.classList.remove('show'); banner.classList.add('hidden'); }, 4500);
}
function renderNews() {
  const n = Object.entries(S.news || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.createdAt - a.createdAt).slice(0, 30);
  $('updatesList').innerHTML = n.length ? n.map(u => `<article class="update-item"><strong>${esc(u.title)}</strong><p>${esc(u.message)}</p><time>${when(u.createdAt)}</time></article>`).join('') : '<div class="empty">No updates yet. Check back soon.</div>';
}
async function loadFeed() { // GitHub Actions + CricketData snapshot (optional)
  try { const r = await fetch('./live-score.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return; const p = await r.json(), m = p.match;
    if (!m || !m.team1 || !p.fetchedAt) { $('feedBox').innerHTML = ''; return; }
    $('feedBox').innerHTML = `<article class="mcard feed"><div class="row"><span class="badge live">AUTO FEED</span><span class="muted small">CricketData • ${when(p.fetchedAt)}</span></div><div class="mrow"><span>${esc(m.team1)}</span><b>${esc(m.score1)}</b></div><div class="mrow"><span>${esc(m.team2)}</span><b>${esc(m.score2)}</b></div><p class="small muted">${esc(m.status)}</p></article>`; } catch { }
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-id],[data-t],[data-i],[data-v]'); if (!t) return;
  if (t.dataset.id) { S.sel = null; S.settings = { ...S.settings, featured: t.dataset.id }; pick(true); renderChips(); renderGrid(); location.hash = '#live'; }
  else if (t.dataset.t) { S.tab = t.dataset.t; renderMatch(); } else if (t.dataset.i) { S.inn = +t.dataset.i; renderMatch(); } else if (t.dataset.v) { S.vid = t.dataset.v; renderVideos(); $('video').scrollIntoView({ behavior: 'smooth' }); }
});
(async () => {
  store = await createStore();
  store.watch('settings', v => { S.settings = v || {}; renderStatic(); pick(); });
  store.watch('matchInfo', v => { S.info = v || {}; pick(); renderChips(); renderGrid(); if (!S.sel) renderMatch(); });
  store.watch('matchSum', v => { S.sum = v || {}; pick(); renderChips(); renderGrid(); });
  store.watch('videos', v => { S.videos = v || {}; renderVideos(); });
  store.watch('news', v => { S.news = v || {}; renderNews(); });
  loadFeed(); setInterval(loadFeed, 5 * 60 * 1000);
})();
