import { PROMPT_FIELDS, PROMPT_GROUPS } from './prompt-fields.js';

const $ = (id) => document.getElementById(id);
const toast = (msg) => {
  const el = $('toast');
  el.hidden = !msg;
  el.textContent = msg || '';
  if (msg) setTimeout(() => { if (el.textContent === msg) el.hidden = true; }, 4200);
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const enCopy = (s) => String(s ?? '')
  .replace(/^Tarea cerrada:/i, 'Task closed:')
  .replace(/^Tarea hecha:/i, 'Task closed:')
  .replace(/^Contacto creado:/i, 'Contact created:')
  .replace(/^Llamada:/i, 'Call:')
  .replace(/^Construir:/i, 'Build:')
  .replace(/^Orquestador:/i, 'Floor chief:')
  .replace(/^Cita creada:/i, 'Appointment created:')
  .replace(/^Inspección marcada hecha/i, 'Inspection marked done')
  .replace(/^Inspección completed/i, 'Inspection completed')
  .replace(/Siguiente hilo: photo report/i, 'Next: photo report')
  .replace(/^Marcado do-not-contact/i, 'Marked do-not-contact')
  .replace(/^DNC levantado/i, 'DNC cleared')
  .replace(/^DNC quitado/i, 'DNC cleared')
  .replace(/\bOutcome: yes_inspection\b/g, 'Outcome: Yes — inspection')
  .replace(/\byes_inspection\b/g, 'Yes — inspection');
const api = async (path, opts = {}) => {
  const r = await fetch(path, {
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
};
const fmtWhen = (isoStr) => {
  if (!isoStr) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(isoStr));
  } catch { return isoStr; }
};
const userName = (id) => (window.__boot?.users || []).find((u) => u.id === id)?.name || id || '—';

const ICONS = {
  dashboard: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M3 3h8v8H3zm10 0h8v5h-8zM3 13h8v8H3zm10 7h8v-9h-8z"/></svg>',
  conversations: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M4 4h16v12H7l-3 3z"/></svg>',
  calendars: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M7 2h2v2h6V2h2v2h3v18H4V4h3zm13 6H4v12h16z"/></svg>',
  contacts: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5z"/></svg>',
  opportunities: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M3 4h18l-4 7 4 7H3l4-7z"/></svg>',
  marketing: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M3 10v4l10 5V5zm12 1h6v2h-6z"/></svg>',
  automation: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M11 2h2l1 4h3l-2 3 2 3h-3l-1 4h-2l-1-4H7l2-3-2-3h3z"/></svg>',
  sites: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M4 4h16v16H4zm2 4h12v10H6z"/></svg>',
  reputation: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 2l2.4 7.4H22l-6 4.6 2.3 7-6.3-4.6L5.7 21 8 14 2 9.4h7.6z"/></svg>',
  reporting: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M4 20V10h3v10zm6 0V4h3v16zm6 0v-7h3v7z"/></svg>',
  leads: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 2a7 7 0 0 1 7 7c0 5.25-7 13-7 13S5 14.25 5 9a7 7 0 0 1 7-7zm0 9.5A2.5 2.5 0 1 0 9.5 9 2.5 2.5 0 0 0 12 11.5z"/></svg>',
};

const NAV = [
  ['dashboard', 'Dashboard'],
  ['conversations', 'Conversations'],
  ['calendars', 'Calendars'],
  ['contacts', 'Contacts'],
  ['leads', 'Leads'],
  ['opportunities', 'Opportunities'],
  ['marketing', 'Marketing'],
  ['automation', 'Automation'],
  ['sites', 'Sites'],
  ['reputation', 'Reputation'],
  ['reporting', 'Reporting'],
];

const TITLES = Object.fromEntries(NAV.concat([['settings', 'Connectors'], ['connectors', 'Connectors'], ['contact', 'Contact']]));

const state = { view: 'dashboard', id: '', smart: 'all', tab: 'activity', assetId: '', wfId: '', n8nTab: 'editor', mktCh: 'instagram', mktKind: 'png', mktMode: 'plan', mktProvider: 'photoreal_ai', fresh: false, prodReq: '', briefAssetId: '', refFileId: '', refUrl: '', refName: '' };

function route() {
  const raw = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/');
  state.view = raw[0] || 'dashboard';
  state.id = decodeURIComponent(raw[1] || '');
  if (state.view === 'payments') { location.hash = '#/opportunities'; return; }
  if (state.view === 'settings') { location.hash = '#/connectors'; return; }
  if (state.view === 'marketing') {
    if (state.id === 'queue') {
      state.assetId = '';
      state.fresh = true;
    } else if (state.id) {
      state.assetId = state.id;
      state.fresh = false;
    } else {
      state.assetId = '';
      state.fresh = true;
    }
  }
  document.body.dataset.view = state.view === 'marketing' ? 'marketing' : state.view;
  document.querySelectorAll('#nav a, .sb-foot').forEach((a) => a.classList.toggle('on', a.dataset.view === state.view || (a.dataset.view === 'connectors' && state.view === 'settings')));
  $('pageTitle').textContent = (state.view === 'marketing' && state.id === 'queue') ? 'Posting queue' : (TITLES[state.view] || 'Supreme Roofing');
  render().catch((e) => { $('main').innerHTML = `<p class="empty">${esc(e.message)}</p>`; toast(e.message); });
}

function goMkt(id) {
  if (!id) {
    state.prodReq = '';
    state.briefAssetId = '';
    state.fresh = true;
  }
  const next = id ? '#/marketing/' + encodeURIComponent(id) : '#/marketing';
  if (location.hash === next) viewMarketing();
  else location.hash = next;
}

async function recutPiece(id, issues, lowViewed) {
  const out = await api(`/api/assets/${encodeURIComponent(id)}/recut`, {
    method: 'POST',
    body: { issues: issues || [], lowViewed: !!lowViewed },
  });
  state.mktMode = 'build';
  if (out.asset?.briefRequest) state.prodReq = out.asset.briefRequest;
  toast(out.plan?.note || 'Recut notes are on the piece');
  goMkt(id);
  return out;
}

function goAuto() {
  const next = '#/automation';
  if (location.hash === next) viewAutomation();
  else location.hash = next;
}

async function runAutomate(btn) {
  if (btn) btn.disabled = true;
  toast('Installing the marketing minds in n8n…');
  try {
    const out = await api('/api/n8n/automate', { method: 'POST', body: { activate: true } });
    toast(out.week?.note || 'Marketing minds are in n8n');
    goAuto();
  } catch (e) { toast(e.message); }
  if (btn) btn.disabled = false;
}

function ecoPillsHtml(eco) {
  return `<div class="eco-pills">${(eco?.pills || []).map((p) => `<span class="eco-pill ${p.on ? 'on' : 'off'}">${esc(p.label)}</span>`).join('')}</div>`;
}

function chLabel(c) {
  const x = String(c || '').toLowerCase();
  if (x === 'tiktok') return 'TikTok';
  if (x === 'youtube') return 'YouTube';
  return 'Instagram';
}
function chCode(c) {
  const x = String(c || '').toLowerCase();
  if (x === 'tiktok') return 'TT';
  if (x === 'youtube') return 'YT';
  return 'IG';
}
function statusLabel(st) {
  const x = String(st || '').toLowerCase();
  if (x === 'published' || x === 'posted') return 'Posted';
  if (x === 'queued' || x === 'scheduled') return 'In queue';
  if (x === 'ready') return 'Approved';
  if (x === 'plan') return 'Plan';
  if (x === 'discarded') return 'Discarded';
  if (x === 'review') return 'Review';
  if (x === 'recut') return 'Recut';
  if (x === 'publishing') return 'Publishing';
  return 'Draft';
}
function railState() {
  try {
    return {
      q: localStorage.getItem('sr.rail.q') !== '0',
      d: localStorage.getItem('sr.rail.d') !== '0',
    };
  } catch { return { q: true, d: true }; }
}
function setRail(which, on) {
  try { localStorage.setItem('sr.rail.' + which, on ? '1' : '0'); } catch { /* ignore */ }
}
function bindRails(root) {
  if (!root) return;
  const apply = () => {
    const { q, d } = railState();
    root.classList.toggle('q-off', !q);
    root.classList.toggle('d-off', !d);
    const bq = $('btnRailQ');
    const bd = $('btnRailD');
    if (bq) {
      bq.textContent = q ? 'Hide pieces' : 'Show pieces';
      bq.classList.toggle('need', !q);
      bq.setAttribute('aria-pressed', q ? 'true' : 'false');
    }
    if (bd) {
      bd.textContent = d ? 'Hide fields' : 'Show fields';
      bd.classList.toggle('need', !d);
      bd.setAttribute('aria-pressed', d ? 'true' : 'false');
    }
  };
  const bq = $('btnRailQ');
  const bd = $('btnRailD');
  if (bq) bq.onclick = () => { setRail('q', !railState().q); apply(); };
  if (bd) bd.onclick = () => { setRail('d', !railState().d); apply(); };
  apply();
}
function stageBarHtml(mid) {
  return `<div class="st-bar">
    <button type="button" class="st-bar-btn" id="btnRailQ" aria-pressed="true">Hide pieces</button>
    <span class="st-bar-mid">${esc(mid || '')}</span>
    <button type="button" class="st-bar-btn" id="btnRailD" aria-pressed="true">Hide fields</button>
  </div>`;
}
function thumbHtml(a) {
  if (a?.imageUrl) return `<img src="${esc(a.imageUrl)}" alt="">`;
  if (a?.videoUrl) return '<i class="pq-vid"></i>';
  return '';
}
function weekHtml(week, pickId, lookup = {}) {
  if (!week?.days?.length) return '';
  const today = chicagoYmd();
  const count = week.days.reduce((n, d) => n + ((d.items || []).length), 0);
  const start = week.start || week.days[0]?.ymd || '';
  const end = week.end || week.days[week.days.length - 1]?.ymd || '';
  const range = start && end
    ? `${labelYmd(start).replace(/^[A-Za-z]+,\s*/, '')} – ${labelYmd(end).replace(/^[A-Za-z]+,\s*/, '')}`
    : 'America/Chicago';
  return `<div class="wk">
    <header class="wk-head">
      <div>
        <div class="st-kicker">Week · America/Chicago</div>
        <h3>This week</h3>
      </div>
      <p class="wk-meta"><b>${count}</b> ${count === 1 ? 'piece' : 'pieces'} · ${esc(range)}</p>
    </header>
    <div class="wk-scroller">
      <div class="wk-grid">
        ${week.days.map((d) => {
          const [y, m, day] = String(d.ymd || '').split('-').map(Number);
          const wd = y
            ? new Date(Date.UTC(y, m - 1, day, 12)).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
            : (d.label || '');
          const num = y ? String(day) : '';
          const items = d.items || [];
          const isToday = d.ymd === today;
          return `<section class="wk-day ${isToday ? 'is-today' : ''} ${items.length ? '' : 'is-empty'}">
            <header>
              <span><b>${esc(wd)}</b><em>${esc(num)}</em></span>
              ${isToday ? '<i>Today</i>' : (items.length ? `<i>${items.length}</i>` : '')}
            </header>
            <div class="wk-slots">
              ${items.length ? items.map((a) => {
                const full = lookup[a.id] || {};
                const img = a.imageUrl || full.imageUrl || '';
                const vid = a.videoUrl || full.videoUrl || '';
                return `<button type="button" class="wk-card ${a.id === pickId ? 'on' : ''}" data-pick="${esc(a.id)}">
                  <span class="wk-thumb">${img ? `<img src="${esc(img)}" alt="">` : (vid ? '<i class="pq-vid"></i>' : '')}</span>
                  <span class="wk-copy">
                    <em>${esc(chCode(a.channel))}${a.time ? ' · ' + esc(a.time) : ''}</em>
                    <b>${esc(a.title || 'Untitled')}</b>
                    <small>${esc(statusLabel(a.status || full.status))}</small>
                  </span>
                </button>`;
              }).join('') : '<p class="wk-void">Open</p>'}
            </div>
          </section>`;
        }).join('')}
      </div>
    </div>
  </div>`;
}
function fieldVal(dir, key) {
  const row = (dir?.fields || []).find((f) => f.key === key);
  return String(row?.effective || row?.value || '').trim();
}

function layoutPreviewHtml(sel, dir) {
  const headline = fieldVal(dir, 'headline') || sel.headline || sel.memorable || '';
  const cta = fieldVal(dir, 'cta') || sel.cta || 'Free Commercial Roof Inspection & Photo Report';
  const kicker = fieldVal(dir, 'kicker') || '';
  if (!headline) {
    return `<div class="st-slate"><b>Waiting on n8n</b><small>Run plan calls Prompt Architect. Then you will see the layout here.</small></div>`;
  }
  return `<div class="st-layout">
    <span class="st-layout-tag">Layout preview · n8n fields · not the final roof photo</span>
    ${kicker ? `<em>${esc(kicker)}</em>` : ''}
    <b>${esc(headline)}</b>
    <span class="st-layout-cta">${esc(cta)}</span>
  </div>`;
}

function pieceMediaHtml(sel, dir) {
  if (!sel) return '';
  const vid = sel.videoUrl || '';
  const img = sel.imageUrl || '';
  const empty = !vid && !img;
  const media = vid
    ? `<video src="${esc(vid)}" poster="${esc(img)}" controls playsinline preload="metadata"></video>`
    : (img ? `<img src="${esc(img)}" alt="">` : layoutPreviewHtml(sel, dir));
  const frame = (!empty && img && !vid)
    ? `<button type="button" class="st-phone can-zoom" id="btnZoom" aria-label="View full size">${media}</button>`
    : `<div class="st-phone">${media}</div>`;
  return `<div class="st-hero ${empty ? 'is-empty' : ''}">
    ${frame}
    <div class="st-hero-meta">
      <em>${esc(chLabel(sel.channel))} · ${esc(statusLabel(sel.status))}</em>
      <h3>${esc(sel.title || 'Untitled')}</h3>
      ${sel.memorable || sel.headline ? `<p>${esc(sel.memorable || sel.headline)}</p>` : ''}
      <small>${vid ? 'Video · play to see how it opens' : (img ? 'Still · tap the photo to see it full size' : 'Plan from n8n · Build composes the real roof')}</small>
      ${empty ? `<div class="st-hero-ops">
        <button type="button" class="btn" id="btnComposeHero">Build after you read the fields</button>
        <button type="button" class="btn" id="btnTakeHero">Another design</button>
      </div>` : ''}
    </div>
  </div>`;
}

function thinkHtml(eco, sel) {
  const arch = sel?.architect;
  const via = arch?.via === 'n8n' ? 'n8n Prompt Architect wrote the 14 fields'
    : arch?.via === 'engine' ? 'n8n missed · local engine filled the fields'
      : arch?.via === 'n8n-miss' ? 'n8n Prompt Architect did not answer'
        : 'Prompt Architect has not run yet';
  const thoughts = (eco?.thinking || []).slice(0, 6);
  const mine = (eco?.memory || []).filter((m) => !sel || m.assetId === sel.id).slice(0, 4);
  return `<div class="st-think">
    <div class="st-kicker">What the minds did</div>
    <p><b>${esc(via)}</b>${arch?.at ? ` · ${esc(fmtWhen(arch.at))}` : ''}${arch?.summary ? `<br>${esc(arch.summary)}` : ''}</p>
    ${sel?.approved && !sel?.discarded ? '<p>You approved this. It can enter the posting queue.</p>' : ''}
    ${sel?.discarded ? '<p>You discarded this. It will not post.</p>' : ''}
    ${thoughts.length ? `<ul>${thoughts.map((t) => `<li><code>${esc(t.by || 'n8n')}</code> ${esc(t.action)}${t.note ? ` — ${esc(String(t.note).slice(0, 140))}` : ''} <small>${esc(fmtWhen(t.at))}</small></li>`).join('')}</ul>` : '<p class="st-note">No n8n thoughts yet. Run plan calls Prompt Architect.</p>'}
    ${mine.length ? `<div class="st-kicker">Approvals on this book</div><ul>${mine.map((m) => `<li>${esc(m.kind)} — ${esc(String(m.text || '').slice(0, 140))} <small>${esc(fmtWhen(m.at))}</small></li>`).join('')}</ul>` : ''}
  </div>`;
}

function architectBannerHtml(sel) {
  if (!sel) return '';
  const v = sel.architect?.via || '';
  const arch = v === 'n8n' ? '<p class="st-arch ok">14 fields from n8n Prompt Architect.</p>'
    : (v === 'engine' || v === 'n8n-miss') ? '<p class="st-arch warn">Prompt Architect in n8n did not answer. Fields came from the local engine. Run Prompt Architect again.</p>'
      : (v === 'seed' || !v) ? '<p class="st-arch warn">Prompt Architect has not written this piece yet.</p>' : '';
  const g = sel.gate;
  if (!g) return arch;
  const n = (g.issues || []).filter((i) => i.severity === 'block').length;
  const sight = g.sight || {};
  const ocrMiss = (g.issues || []).find((i) => i.code === 'ocr_miss');
  const ocrLine = sight.ocr
    ? `OCR read: “${String(sight.ocr).slice(0, 90)}${String(sight.ocr).length > 90 ? '…' : ''}”`
    : (ocrMiss ? ocrMiss.label : (sight.brightness != null ? `Sight brightness ${sight.brightness}/255 · no lettering OCR yet` : ''));
  const gate = g.ok
    ? `<p class="st-arch ok">Quality gate ${g.score}/100 · auditor · sight · director.${ocrLine ? `<br><small>${esc(ocrLine)}</small>` : ''}</p>`
    : `<p class="st-arch warn">Quality gate blocked (${n} deformit${n === 1 ? 'y' : 'ies'}). ${(g.issues || []).filter((i) => i.severity === 'block').map((i) => i.label).slice(0, 3).join(' · ') || 'Run Quality gate'}.${ocrLine ? `<br><small>${esc(ocrLine)}</small>` : ''}</p>`;
  return arch + gate;
}

function pieceActionsHtml(sel, built) {
  if (!sel) return '';
  return `<div class="st-piece-bar">
    ${built ? '<button type="button" class="btn" id="btnZoomBar">View full size</button>' : ''}
    <button type="button" class="btn primary" id="btnAp">${sel.approved && !sel.discarded ? 'Approved' : 'Approve'}</button>
    <button type="button" class="btn" id="btnDisc" ${sel.discarded ? 'disabled' : ''}>Discard</button>
    <button type="button" class="btn" id="btnSaveCopy">Save copy</button>
    <button type="button" class="btn" id="btnArchitect">Run Prompt Architect</button>
    <button type="button" class="btn" id="btnRefreshPlan">Refresh plan</button>
    <button type="button" class="btn" id="btnNewTake">New take</button>
    <button type="button" class="btn" id="btnGate">Quality gate</button>
    <button type="button" class="btn danger" id="btnDel">${built ? 'Delete piece' : 'Delete plan'}</button>
  </div>`;
}

function fieldOpsHtml(key, sel) {
  if (!sel) return '';
  const kept = (sel.locks || []).includes(key);
  const canUndo = (sel.history || {})[key] > 0;
  return `<span class="st-field-ops">
    <button type="button" class="${kept ? 'on' : ''}" data-keep="${esc(key)}" title="Architect will not change this field">${kept ? 'Kept' : 'Keep'}</button>
    <button type="button" data-refresh="${esc(key)}" title="Rewrite this field">Refresh</button>
    <button type="button" data-another="${esc(key)}" title="A different take of this field">Another</button>
    <button type="button" data-undo="${esc(key)}" ${canUndo ? '' : 'disabled'} title="Restore the last version">Undo</button>
  </span>`;
}

function capKeyOf(ch) {
  return ch === 'tiktok' ? 'caption_tiktok' : ch === 'youtube' ? 'caption_youtube' : 'caption_instagram';
}

function openZoom(sel) {
  if (!sel?.imageUrl && !sel?.videoUrl) return;
  $('modal').hidden = false;
  $('modal').innerHTML = `<div class="sheet st-zoom-sheet">
    ${sel.videoUrl
      ? `<video src="${esc(sel.videoUrl)}" poster="${esc(sel.imageUrl || '')}" controls autoplay playsinline></video>`
      : `<img src="${esc(sel.imageUrl)}" alt="${esc(sel.title || '')}">`}
    <button type="button" class="btn" id="zoomClose">Close</button>
  </div>`;
  $('modal').onclick = (e) => { if (e.target.id === 'modal') closeModal(); };
  $('zoomClose').onclick = closeModal;
}

async function saveCopy(sel, quiet = false) {
  if (!sel) return;
  saveDraft();
  if ($('pf_subject')) await api(`/api/assets/${sel.id}/prompt`, { method: 'PATCH', body: { fields: collectPromptFields() } });
  await api(`/api/assets/${sel.id}`, {
    method: 'PATCH',
    body: {
      caption: $('capBody')?.value || '',
      channel: state.mktCh,
      brief: $('prodReq')?.value || state.prodReq || '',
    },
  });
  if (!quiet) toast('Copy saved');
}

function archToast(out) {
  const v = out?.architect?.via || out?.copy?.via || '';
  if (out?.copy && !out?.architect) return out.copy.ok ? 'Caption rewritten' : (out.copy.error || 'Caption did not rewrite');
  if (v === 'n8n') return 'Prompt Architect (n8n) wrote the fields';
  if (v === 'engine') return 'n8n did not answer — local engine filled the fields';
  return 'Prompt Architect did not write fields';
}

async function runMktArchitect(sel, body, busyEl, busyLabel) {
  if (!sel) return;
  if (busyEl) {
    busyEl.disabled = true;
    if (busyLabel) busyEl.textContent = busyLabel;
  }
  await saveCopy(sel, true).catch(() => {});
  const out = await api(`/api/assets/${sel.id}/architect`, { method: 'POST', body: { instruction: (state.prodReq || '').trim(), channel: state.mktCh, ...body } });
  toast(archToast(out));
  viewMarketing();
  return out;
}

function goQueue() {
  const next = '#/marketing/queue';
  if (location.hash === next) viewPostingQueue();
  else location.hash = next;
}

function isoToChicagoLocal(iso) {
  const d = iso ? new Date(iso) : new Date(Date.now() + 5 * 60 * 1000);
  if (Number.isNaN(d.getTime())) return isoToChicagoLocal('');
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

function intervalLabel(mins) {
  const n = Number(mins) || 240;
  if (n % 1440 === 0) return n / 1440 === 1 ? 'every day' : `every ${n / 1440} days`;
  if (n % 60 === 0) return n / 60 === 1 ? 'every hour' : `every ${n / 60} hours`;
  return `every ${n} minutes`;
}

function navHtml() {
  $('nav').innerHTML = NAV.map(([id, label]) => `<a href="#/${id}" data-view="${id}">${ICONS[id] || ''}${label}</a>`).join('');
}

function closeModal() { $('modal').hidden = true; $('modal').innerHTML = ''; }
function openModal(html) {
  $('modal').hidden = false;
  $('modal').innerHTML = `<div class="sheet">${html}</div>`;
  $('modal').onclick = (e) => { if (e.target.id === 'modal') closeModal(); };
}

function tags(c) {
  return (c.tags || []).map((t) => `<span class="tag ${t === 'DNC' || c.dnc ? 'dnc' : ''}">${esc(t)}</span>`).join('');
}

let queuePoll = 0;
let autoPoll = 0;
function stopQueuePoll() {
  if (queuePoll) { clearInterval(queuePoll); queuePoll = 0; }
}
function stopAutoPoll() {
  if (autoPoll) { clearInterval(autoPoll); autoPoll = 0; }
}

async function render() {
  stopQueuePoll();
  stopAutoPoll();
  const v = state.view;
  if (v === 'dashboard') return viewDashboard();
  if (v === 'contacts' && state.id) return viewContact(state.id);
  if (v === 'contacts') return viewContacts();
  if (v === 'leads') return viewLeads();
  if (v === 'conversations') return viewConversations();
  if (v === 'calendars') return viewCalendar();
  if (v === 'opportunities') return viewOpps();
  if (v === 'marketing' && state.id === 'queue') return viewPostingQueue();
  if (v === 'marketing') return viewMarketing();
  if (v === 'automation') return viewAutomation();
  if (v === 'sites') return viewSites();
  if (v === 'reputation') return viewReputation();
  if (v === 'reporting') return viewReporting();
  if (v === 'settings' || v === 'connectors') return viewConnectors();
  $('main').innerHTML = honest(v, 'That screen is not wired yet.');
}

function honest(title, text) {
  return `<div class="card"><h2>${esc(title)}</h2><p class="empty">${esc(text)}</p></div>`;
}

async function viewDashboard() {
  const [d, n8n] = await Promise.all([api('/api/crm/dashboard'), api('/api/n8n/status').catch(() => ({}))]);
  paintN8n(n8n);
  $('main').innerHTML = `
    <div class="spine">
      <span>Form /book</span><i></i><span>Contact + thread</span><i></i><span>Call → booked</span><i></i><span>Inspect</span><i></i><span>Report</span><i></i><span>Studio + n8n</span>
    </div>
    <div class="stats">
      <div class="stat"><span>Contacts</span><b>${d.stats.contacts}</b></div>
      <div class="stat"><span>Open opportunities</span><b>${d.stats.opportunities}</b></div>
      <div class="stat"><span>Appointments today</span><b>${d.stats.appointmentsToday}</b></div>
      <div class="stat"><span>Open tasks</span><b>${d.stats.openTasks || 0}</b></div>
    </div>
    <div class="card" style="margin-bottom:12px">
      <h2>Commercial roofing pipeline</h2>
      <div class="pipe">${d.pipeline.map((s) => `<i>${esc(s.label)}<b>${s.count}</b></i>`).join('')}</div>
    </div>
    <div class="grid-2">
      <div class="card">
        <h2>Upcoming</h2>
        ${d.upcoming.length ? d.upcoming.map((a) => `<div class="row go" data-cid="${esc(a.contactId)}">
          <span>${esc(a.title)}<br><small>${esc(a.contact?.name || a.contactId)}</small></span>
          <span><small>${fmtWhen(a.start)}</small>
            ${a.status === 'confirmed' && a.calendarId === 'inspections' ? `<button class="btn" data-doneap="${esc(a.id)}">Done</button>` : ''}
          </span>
        </div>`).join('') : '<p class="empty">No appointments</p>'}
      </div>
      <div class="card">
        <h2>Tasks</h2>
        ${d.tasks.length ? d.tasks.map((t) => `<div class="row">
          <span class="go" data-cid="${esc(t.contactId)}">${esc(t.title)}<br><small>${esc(t.contact?.name || '')}</small></span>
          <span><small>${fmtWhen(t.due)}</small> <button class="btn" data-donetk="${esc(t.id)}">Done</button></span>
        </div>`).join('') : '<p class="empty">Nothing open</p>'}
      </div>
    </div>
    <div class="card" style="margin-top:12px">
      <h2>Live spine</h2>
      ${(d.activity || []).map((a) => `<div class="row ${a.contactId ? 'go' : ''}" data-cid="${esc(a.contactId || '')}"><span>${esc(enCopy(a.text))}</span><small>${fmtWhen(a.at)} · ${esc(a.contact?.name || a.kind)}</small></div>`).join('') || '<p class="empty">No events yet</p>'}
    </div>`;
  $('main').querySelectorAll('[data-cid]').forEach((el) => {
    el.onclick = (e) => {
      if (e.target.closest('button')) return;
      if (el.dataset.cid) location.hash = '#/contacts/' + el.dataset.cid;
    };
  });
  $('main').querySelectorAll('[data-donetk]').forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    try { await api('/api/crm/tasks/' + b.dataset.donetk + '/complete', { method: 'POST', body: {} }); toast('Task closed'); viewDashboard(); }
    catch (err) { toast(err.message); }
  });
  $('main').querySelectorAll('[data-doneap]').forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    try { await api('/api/crm/appointments/' + b.dataset.doneap + '/complete', { method: 'POST', body: { status: 'showed' } }); toast('Inspection → inspected'); viewDashboard(); }
    catch (err) { toast(err.message); }
  });
}

async function viewContacts() {
  const data = await api('/api/crm/contacts?smart=' + encodeURIComponent(state.smart));
  $('main').innerHTML = `
    <div class="toolbar">
      <input class="grow" id="cq" placeholder="Filter contacts">
      <button class="btn primary" id="cAdd">Add contact</button>
    </div>
    <div class="layout">
      <div class="smart">
        ${[['all', 'All contacts'], ['leads', 'Lead sessions'], ['booked', 'Inspection booked'], ['web', 'Web form'], ['review', 'Review ready'], ['dnc', 'Do-not-contact'], ['demo', 'Demo'], ['inbox', 'Studio inbox']].map(([k, l]) => `<button type="button" data-smart="${k}" class="${state.smart === k ? 'on' : ''}">${l}</button>`).join('')}
      </div>
      <table class="ghl">
        <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Property</th><th>Tags</th><th>Stage</th></tr></thead>
        <tbody>
          ${data.contacts.map((c) => `<tr data-id="${esc(c.id)}">
            <td><b>${esc(c.name)}</b>${c.dnc ? ' <span class="badge-dnc">DNC</span>' : ''}<br><small>${esc(c.company || '')}</small></td>
            <td>${esc(c.phone)}</td><td>${esc(c.email)}</td>
            <td>${esc(c.address || '')}<br><small>${esc(c.city || '')}</small></td>
            <td>${tags(c)}</td>
            <td>${esc(c.opportunity?.stage || '—')}</td>
          </tr>`).join('') || '<tr><td colspan="6" class="empty">No contacts</td></tr>'}
        </tbody>
      </table>
    </div>`;
  $('main').querySelectorAll('[data-smart]').forEach((b) => b.onclick = () => { state.smart = b.dataset.smart; viewContacts(); });
  $('main').querySelectorAll('tr[data-id]').forEach((tr) => tr.onclick = () => { location.hash = '#/contacts/' + tr.dataset.id; });
  $('cAdd').onclick = addContactModal;
  $('cq').oninput = () => {
    const q = $('cq').value.toLowerCase();
    $('main').querySelectorAll('tbody tr').forEach((tr) => { tr.style.display = tr.innerText.toLowerCase().includes(q) ? '' : 'none'; });
  };
}

async function viewContact(id) {
  const data = await api('/api/crm/contacts/' + encodeURIComponent(id));
  const c = data.contact;
  const tab = state.tab;
  const stage = c.opportunity?.stage || '';
  $('pageTitle').textContent = c.name;
  const line = (data.timeline || []).map((m) => {
    if (m.kind === 'message') {
      return `<div class="bubble ${m.direction === 'in' ? 'in' : 'out'}">${esc(enCopy(m.text))}<span class="meta">${esc(m.channel)} · ${fmtWhen(m.at)} · ${esc(m.status || '')}</span></div>`;
    }
    return `<div class="tick"><b>${esc(m.kind)}</b> ${esc(enCopy(m.text))}<span>${fmtWhen(m.at)}</span></div>`;
  }).join('') || '<p class="empty">No timeline yet.</p>';
  const next = { booked: 'inspected', inspected: 'report', report: 'quoted', quoted: 'won' }[stage];
  const nextLabel = { inspected: 'Inspection done', report: 'Report sent', quoted: 'Mark quoted', won: 'Mark won' }[next];
  $('main').innerHTML = `
    <div class="contact-head">
      <div class="avatar" style="width:48px;height:48px;font-size:18px">${esc((c.firstName || '?')[0])}</div>
      <div class="who grow">
        <b>${esc(c.name)} ${c.dnc ? '<span class="badge-dnc">DO NOT CONTACT</span>' : ''}</b>
        <p>${esc(c.title || c.role || '')} · ${esc(c.company || '')}<br>${esc(c.address || '')}, ${esc(c.city || '')} ${esc(c.state || '')}</p>
      </div>
      <button class="btn" id="btnCall">Call sheet</button>
      <button class="btn" id="btnReport">Photo report</button>
      ${next ? `<button class="btn primary" id="btnAdv" data-to="${next}">${esc(nextLabel)}</button>` : ''}
      <button class="btn" id="btnReview">Ask review</button>
      <a class="btn" href="tel:${esc(digits(c.phone))}">Dial</a>
      <button class="btn danger" id="btnDnc">${c.dnc ? 'Clear DNC' : 'Do not contact'}</button>
    </div>
    <div class="tabs">
      ${[['activity', 'Timeline'], ['opps', 'Pipeline'], ['appts', 'Calendar'], ['tasks', 'Tasks'], ['report', 'Photo report']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}
    </div>
    <div class="split">
      <div>
        ${tab === 'activity' ? `<div class="thread"><div class="msgs">${line}</div>
          <p class="warn">SMS/email are logged. Nothing leaves this machine until Twilio/Gmail is connected.</p>
          <div class="composer">
            <select id="ch"><option value="sms">SMS</option><option value="email">Email</option><option value="note">Note</option></select>
            <textarea id="msgBody" rows="2" placeholder="${c.dnc ? 'Blocked by DNC' : 'Log a note on this record'}" ${c.dnc ? 'disabled' : ''}></textarea>
            <button class="btn primary" id="sendMsg" ${c.dnc ? 'disabled' : ''}>Log</button>
          </div></div>` : ''}
        ${tab === 'opps' ? listBlock(c.opportunities, (o) => `<div class="row"><span>${esc(o.name)}<br><small>${esc(o.stage)}</small></span><small>${esc(o.service)}</small></div>`) : ''}
        ${tab === 'appts' ? listBlock(data.appointments, (a) => `<div class="row"><span>${esc(a.title)}<br><small>${esc(a.accessNote || a.status)}</small></span>
            <span><small>${fmtWhen(a.start)}</small>${a.status === 'confirmed' ? ` <button class="btn" data-doneap="${esc(a.id)}">Done</button>` : ''}</span></div>`) : ''}
        ${tab === 'tasks' ? listBlock(data.tasks, (t) => `<div class="row"><span>${esc(t.title)}<br><small>${esc(t.status)} · ${fmtWhen(t.due)}</small></span>
            ${t.status !== 'done' ? `<button class="btn" data-donetk="${esc(t.id)}">Done</button>` : '<small>done</small>'}</div>`) : ''}
        ${tab === 'report' ? photoReportHtml(c, data.report) : ''}
      </div>
      <aside class="facts">
        <h3>Contact info</h3>
        <div><dt>Phone</dt><dd>${esc(c.phone)}</dd></div>
        <div><dt>Email</dt><dd>${esc(c.email)}</dd></div>
        <div><dt>Assigned</dt><dd>${esc(userName(c.assignedTo))}</dd></div>
        <div><dt>Source</dt><dd>${esc(c.source)}</dd></div>
        <div><dt>Stage</dt><dd>${esc(stage || '—')}</dd></div>
        <div><dt>License context</dt><dd>IL #104.018326</dd></div>
        <p class="muted" style="margin:12px 0 0">Setter converts to inspection. Inspector closes the appointment. Report / quoted / won stay on this thread.</p>
      </aside>
    </div>`;
  $('main').querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { state.tab = b.dataset.tab; viewContact(id); });
  $('btnCall').onclick = () => callSheet(c);
  $('btnReport').onclick = () => { state.tab = 'report'; viewContact(id); };
  bindPhotoReport(id, data.report);
  const adv = $('btnAdv');
  if (adv) adv.onclick = async () => {
    try {
      if (adv.dataset.to === 'inspected') {
        const ap = (data.appointments || []).find((a) => a.status === 'confirmed' && a.calendarId === 'inspections');
        if (ap) {
          await api('/api/crm/appointments/' + ap.id + '/complete', { method: 'POST', body: { status: 'showed' } });
          toast('Inspection done → inspected + report task');
          viewContact(id);
          return;
        }
      }
      await api(`/api/crm/contacts/${encodeURIComponent(id)}/advance`, { method: 'POST', body: { to: adv.dataset.to } });
      toast('Pipeline → ' + adv.dataset.to);
      viewContact(id);
    } catch (e) { toast(e.message); }
  };
  $('main').querySelectorAll('[data-doneap]').forEach((b) => b.onclick = async () => {
    try { await api('/api/crm/appointments/' + b.dataset.doneap + '/complete', { method: 'POST', body: { status: 'showed' } }); toast('Inspected'); viewContact(id); }
    catch (e) { toast(e.message); }
  });
  $('main').querySelectorAll('[data-donetk]').forEach((b) => b.onclick = async () => {
    try { await api('/api/crm/tasks/' + b.dataset.donetk + '/complete', { method: 'POST', body: {} }); toast('Task closed'); viewContact(id); }
    catch (e) { toast(e.message); }
  });
  $('btnReview').onclick = async () => {
    try {
      const out = await api(`/api/crm/contacts/${encodeURIComponent(id)}/review-ask`, { method: 'POST', body: {} });
      toast('Review-ask task created. No rating is invented.');
      if (out.google) window.open(out.google, '_blank', 'noopener');
      viewContact(id);
    } catch (e) { toast(e.message); }
  };
  $('btnDnc').onclick = async () => {
    await api(`/api/crm/contacts/${encodeURIComponent(id)}/dnc`, { method: 'POST', body: { on: !c.dnc, note: 'Desde el contacto' } });
    toast(c.dnc ? 'DNC cleared' : 'Marked do-not-contact');
    viewContact(id);
  };
  const send = $('sendMsg');
  if (send) send.onclick = async () => {
    const body = $('msgBody').value.trim();
    if (!body) return;
    try {
      const convId = c.conversationId;
      await api(`/api/crm/conversations/${encodeURIComponent(convId)}/messages`, { method: 'POST', body: { body, channel: $('ch').value } });
      $('msgBody').value = '';
      viewContact(id);
    } catch (e) { toast(e.message); }
  };
}

function photoReportHtml(c, report) {
  const r = report || { photos: [], pages: [], status: 'draft', note: '' };
  const photos = r.photos || [];
  const pages = r.pages || [];
  return `<div class="rpt">
    <p class="muted">Upload the inspector’s roof photos. Captions are your words. The overlay adds IL #104.018326. No damage, leak, or price is invented. Mark sent logs the thread — Gmail is not connected.</p>
    <div class="rpt-up">
      <label class="btn primary">Add photos<input id="rptFiles" type="file" accept="image/*" multiple hidden></label>
      <span class="muted">${photos.length} / 8</span>
    </div>
    <div class="rpt-grid" id="rptGrid">
      ${photos.length ? photos.map((p, i) => `<article class="rpt-card">
        <img src="/_blob/${esc(p.fileId)}" alt="">
        <input data-cap="${i}" placeholder="Caption (your words)" value="${esc(p.caption || '')}">
        <select data-area="${i}">
          <option value="">Area</option>
          ${[['drain', 'Drain'], ['hvac_curb', 'HVAC curb'], ['seam', 'Seam'], ['flashing', 'Flashing'], ['parapet', 'Parapet'], ['membrane', 'Membrane'], ['other', 'Other']].map(([k, l]) => `<option value="${k}" ${p.area === k ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <button type="button" class="btn" data-rm="${i}">Remove</button>
      </article>`).join('') : '<p class="empty">No photos yet. Do not compose without a real roof picture.</p>'}
    </div>
    <label class="rpt-note">Inspector note (optional)
      <textarea id="rptNote" rows="3" placeholder="Access, weather, what you photographed. Not a quote.">${esc(r.note || '')}</textarea>
    </label>
    <div class="st-row">
      <button type="button" class="btn" id="rptSave">Save draft</button>
      <button type="button" class="btn primary" id="rptCompose" ${photos.length ? '' : 'disabled'}>Compose report</button>
      <button type="button" class="btn" id="rptSend" ${pages.length ? '' : 'disabled'}>Mark sent (log only)</button>
    </div>
    ${pages.length ? `<div class="rpt-pages">
      <div class="st-kicker">Composed pages</div>
      ${pages.map((p) => `<a href="${esc(p.url || '/_blob/' + p.fileId)}" target="_blank" rel="noopener"><img src="${esc(p.url || '/_blob/' + p.fileId)}" alt="${esc(p.kind || 'page')}"></a>`).join('')}
    </div>` : ''}
    ${r.status === 'sent' ? '<p class="muted">Marked sent on the thread. Nothing was emailed.</p>' : ''}
  </div>`;
}

function reportPayloadFromDom() {
  const photos = [];
  $('rptGrid')?.querySelectorAll('.rpt-card').forEach((card) => {
    const img = card.querySelector('img');
    const m = String(img?.src || '').match(/FILE_[A-Z0-9]+/);
    if (!m) return;
    photos.push({
      fileId: m[0],
      caption: card.querySelector('[data-cap]')?.value || '',
      area: card.querySelector('[data-area]')?.value || '',
    });
  });
  return { photos, note: $('rptNote')?.value || '' };
}

function bindPhotoReport(contactId, report) {
  const files = $('rptFiles');
  if (!files) return;
  const refresh = () => { state.tab = 'report'; viewContact(contactId); };
  files.onchange = async () => {
    const list = [...(files.files || [])].slice(0, 8);
    const photos = [...(report?.photos || [])];
    for (const f of list) {
      if (photos.length >= 8) break;
      const data = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = reject;
        r.readAsDataURL(f);
      });
      const out = await api('/api/files', { method: 'POST', body: { data, mime: f.type || 'image/jpeg', name: f.name } });
      photos.push({ fileId: out.id, caption: '', area: '' });
    }
    try {
      await api(`/api/crm/contacts/${encodeURIComponent(contactId)}/report`, { method: 'POST', body: { photos, note: $('rptNote')?.value || report?.note || '' } });
      toast('Photos on the report');
      refresh();
    } catch (e) { toast(e.message); }
  };
  $('rptGrid')?.querySelectorAll('[data-rm]').forEach((b) => {
    b.onclick = async () => {
      const photos = [...(report?.photos || [])];
      photos.splice(Number(b.dataset.rm), 1);
      await api(`/api/crm/contacts/${encodeURIComponent(contactId)}/report`, { method: 'POST', body: { photos, note: $('rptNote')?.value || '' } });
      refresh();
    };
  });
  $('rptSave').onclick = async () => {
    try {
      await api(`/api/crm/contacts/${encodeURIComponent(contactId)}/report`, { method: 'POST', body: reportPayloadFromDom() });
      toast('Draft saved');
    } catch (e) { toast(e.message); }
  };
  $('rptCompose').onclick = async () => {
    $('rptCompose').disabled = true;
    toast('Composing pages with the license overlay…');
    try {
      await api(`/api/crm/contacts/${encodeURIComponent(contactId)}/report/compose`, { method: 'POST', body: reportPayloadFromDom() });
      toast('Report composed. Review the pages, then Mark sent.');
      refresh();
    } catch (e) { toast(e.message); $('rptCompose').disabled = false; }
  };
  $('rptSend').onclick = async () => {
    try {
      await api(`/api/crm/contacts/${encodeURIComponent(contactId)}/report/send`, { method: 'POST', body: {} });
      toast('Logged as sent. Nothing was emailed.');
      refresh();
    } catch (e) { toast(e.message); }
  };
}

function listBlock(arr, fn) {
  if (!arr || !arr.length) return '<p class="empty">Empty</p>';
  return `<div class="card">${arr.map(fn).join('')}</div>`;
}

function digits(s) { return String(s || '').replace(/\D/g, ''); }

function callSheet(c) {
  const outcomes = window.__boot.outcomes || [];
  openModal(`
    <h2>Call sheet · ${esc(c.name)}</h2>
    <p class="muted">${esc(c.phone)} · ${esc(c.address || '')}, ${esc(c.city || '')}</p>
    <p class="muted">One outcome per call. Yes — inspection needs access or a window.</p>
    <div class="fields" style="margin:12px 0">
      <div class="field"><label>Note / access</label><textarea id="callNote" rows="3" placeholder="Hatch, site contact, hours to avoid"></textarea></div>
      <div class="field"><label>Inspection / callback time (Chicago)</label><input id="callWhen" type="datetime-local"></div>
    </div>
    <div class="outcomes">
      ${outcomes.map((o) => `<button type="button" class="btn ${o.id === 'yes_inspection' ? 'yes' : ''} ${o.id === 'do_not_contact' ? 'dnc' : ''}" data-out="${o.id}">${esc(o.label)}</button>`).join('')}
    </div>`);
  $('modal').querySelectorAll('[data-out]').forEach((btn) => {
    btn.onclick = async () => {
      const note = $('callNote').value;
      const local = $('callWhen').value;
      const isoStr = local ? new Date(local).toISOString() : '';
      const body = { outcome: btn.dataset.out, note };
      if (btn.dataset.out === 'callback') body.callbackAt = isoStr;
      if (btn.dataset.out === 'yes_inspection') { body.start = isoStr || undefined; body.accessNote = note; }
      try {
        await api(`/api/crm/contacts/${encodeURIComponent(c.id)}/call`, { method: 'POST', body });
        closeModal();
        toast('Outcome: ' + (outcomes.find((o) => o.id === btn.dataset.out)?.label || btn.dataset.out));
        if (state.view === 'contacts' && state.id) viewContact(c.id);
        else location.hash = '#/contacts/' + c.id;
      } catch (e) { toast(e.message); }
    };
  });
}

function addContactModal() {
  openModal(`
    <h2>Add contact</h2>
    <div class="fields">
      <div class="field"><label>First</label><input id="f1"></div>
      <div class="field"><label>Last</label><input id="f2"></div>
      <div class="field"><label>Company</label><input id="f3"></div>
      <div class="field"><label>Phone</label><input id="f4" placeholder="(847)"></div>
      <div class="field"><label>Email</label><input id="f5"></div>
      <div class="field"><label>Property address</label><input id="f6"></div>
      <div class="field"><label>City</label><input id="f7" value="Palatine"></div>
      <div class="field"><label>Role</label>
        <select id="f8"><option value="property_manager">Property manager</option><option value="facility_director">Facility director</option><option value="owner">Owner of record</option></select>
      </div>
      <button class="btn primary" id="saveC">Save</button>
    </div>`);
  $('saveC').onclick = async () => {
    try {
      const out = await api('/api/crm/contacts', { method: 'POST', body: {
        firstName: $('f1').value, lastName: $('f2').value, company: $('f3').value,
        phone: $('f4').value, email: $('f5').value, address: $('f6').value, city: $('f7').value, role: $('f8').value,
      } });
      closeModal();
      location.hash = '#/contacts/' + out.contact.id;
    } catch (e) { toast(e.message); }
  };
}

async function viewConversations() {
  const data = await api('/api/crm/conversations');
  const pick = state.id || data.conversations[0]?.id;
  let thread = { messages: [], conversation: null };
  if (pick) thread = await api('/api/crm/conversations/' + encodeURIComponent(pick));
  const c = thread.conversation?.contact;
  $('main').innerHTML = `
    <div class="layout">
      <div class="inbox">
        ${data.conversations.map((cv) => `<button type="button" class="th ${cv.id === pick ? 'on' : ''}" data-cv="${esc(cv.id)}">
          <b>${esc(cv.contact?.name || '—')}</b>${cv.contact?.dnc ? ' · DNC' : ''}<br>
          <small>${esc(enCopy(cv.lastPreview || ''))}</small>
        </button>`).join('') || '<p class="empty">No threads</p>'}
      </div>
      ${thread.conversation ? `<div class="thread">
        <div class="thread-head">
          <button class="btn" id="openRec">Open contact</button>
          <button class="btn" id="thCall" ${c?.dnc ? 'disabled' : ''}>Call sheet</button>
        </div>
        <div class="msgs">${(thread.messages || []).map((m) => `<div class="bubble ${m.direction === 'in' ? 'in' : 'out'}">${esc(enCopy(m.body))}<span class="meta">${esc(m.channel)} · ${fmtWhen(m.at)} · ${esc(m.status)}</span></div>`).join('') || '<p class="empty">Empty thread — log the first note.</p>'}</div>
        <p class="warn">${c?.dnc ? 'DNC: outbound is blocked.' : 'Log only — no live SMS/email send.'}</p>
        <div class="composer">
          <select id="ch"><option value="sms">SMS</option><option value="email">Email</option><option value="note">Note</option></select>
          <textarea id="msgBody" placeholder="${c?.dnc ? 'Blocked by DNC' : 'Log a note on this thread'}" ${c?.dnc ? 'disabled' : ''}></textarea>
          <button class="btn primary" id="sendMsg" ${c?.dnc ? 'disabled' : ''}>Log</button>
        </div>
      </div>` : '<p class="empty">Pick a thread</p>'}
    </div>`;
  $('main').querySelectorAll('[data-cv]').forEach((b) => b.onclick = () => { state.id = b.dataset.cv; location.hash = '#/conversations/' + b.dataset.cv; });
  const rec = $('openRec');
  if (rec && c?.id) rec.onclick = () => { location.hash = '#/contacts/' + c.id; };
  const thCall = $('thCall');
  if (thCall && c) thCall.onclick = () => callSheet(c);
  const send = $('sendMsg');
  if (send) send.onclick = async () => {
    try {
      await api(`/api/crm/conversations/${encodeURIComponent(pick)}/messages`, { method: 'POST', body: { body: $('msgBody').value, channel: $('ch').value } });
      viewConversations();
    } catch (e) { toast(e.message); }
  };
}

function chicagoYmd(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(d);
}
function addYmd(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function mondayOf(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addYmd(ymd, dow === 0 ? -6 : 1 - dow);
}
function labelYmd(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

async function viewCalendar() {
  const data = await api('/api/crm/appointments');
  if (state.weekStart == null) {
    const next = (data.appointments || []).filter((a) => a.status === 'confirmed').sort((a, b) => String(a.start).localeCompare(String(b.start)))[0];
    state.weekStart = mondayOf(next ? chicagoYmd(new Date(next.start)) : chicagoYmd());
  }
  const days = [...Array(7)].map((_, i) => addYmd(state.weekStart, i));
  const hours = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
  const cell = (day, hour) => {
    const evs = data.appointments.filter((a) => chicagoYmd(new Date(a.start)) === day && hourOf(a.start) === hour);
    return `<div class="cell">${evs.map((a) => `<div class="ev ${a.calendarId === 'callbacks' ? 'cb' : ''}" data-ap="${esc(a.id)}">${esc(a.title)}<br>${esc(a.contact?.name || '')}</div>`).join('')}</div>`;
  };
  $('main').innerHTML = `
    <div class="toolbar">
      <button class="btn" id="wkPrev">‹</button>
      <span class="muted">America/Chicago · ${esc(labelYmd(days[0]))} – ${esc(labelYmd(days[6]))}</span>
      <button class="btn" id="wkNext">›</button>
      <button class="btn" id="wkNow">This week</button>
      <button class="btn primary" id="newAp">Book inspection</button>
    </div>
    <div class="week">
      <div class="hd"></div>
      ${days.map((d) => `<div class="hd">${esc(labelYmd(d))}</div>`).join('')}
      ${hours.map((h) => `<div class="time">${h}:00</div>${days.map((d) => cell(d, h)).join('')}`).join('')}
    </div>`;
  $('wkPrev').onclick = () => { state.weekStart = addYmd(state.weekStart, -7); viewCalendar(); };
  $('wkNext').onclick = () => { state.weekStart = addYmd(state.weekStart, 7); viewCalendar(); };
  $('wkNow').onclick = () => { state.weekStart = mondayOf(chicagoYmd()); viewCalendar(); };
  $('newAp').onclick = bookApptModal;
  $('main').querySelectorAll('[data-ap]').forEach((el) => {
    el.onclick = () => {
      const ap = data.appointments.find((a) => a.id === el.dataset.ap);
      if (!ap) return;
      openModal(`
        <h2>${esc(ap.title)}</h2>
        <p class="muted">${esc(ap.contact?.name || '')} · ${fmtWhen(ap.start)} · ${esc(ap.status)}</p>
        <p class="muted">${esc(ap.accessNote || '')}</p>
        <div class="outcomes">
          <button class="btn" id="apOpen">Open contact</button>
          ${ap.status === 'confirmed' ? '<button class="btn primary" id="apDone">Inspection done</button>' : ''}
          ${ap.status === 'confirmed' ? '<button class="btn danger" id="apNo">No-show</button>' : ''}
        </div>`);
      $('apOpen').onclick = () => { closeModal(); if (ap.contactId) location.hash = '#/contacts/' + ap.contactId; };
      const done = $('apDone');
      if (done) done.onclick = async () => {
        try { await api('/api/crm/appointments/' + ap.id + '/complete', { method: 'POST', body: { status: 'showed' } }); closeModal(); toast('Inspected → pipeline'); viewCalendar(); }
        catch (e) { toast(e.message); }
      };
      const nos = $('apNo');
      if (nos) nos.onclick = async () => {
        try { await api('/api/crm/appointments/' + ap.id + '/complete', { method: 'POST', body: { status: 'noshow' } }); closeModal(); toast('No-show'); viewCalendar(); }
        catch (e) { toast(e.message); }
      };
    };
  });
}
function hourOf(isoStr) {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hour12: false }).format(new Date(isoStr)));
}

function bookApptModal() {
  api('/api/crm/contacts').then((data) => {
    openModal(`
      <h2>Book inspection</h2>
      <div class="fields">
        <div class="field"><label>Contact</label>
          <select id="apC">${data.contacts.filter((c) => !c.dnc).map((c) => `<option value="${esc(c.id)}">${esc(c.name)} — ${esc(c.address || c.city || '')}</option>`).join('')}</select>
        </div>
        <div class="field"><label>Start</label><input id="apS" type="datetime-local"></div>
        <div class="field"><label>Access</label><textarea id="apA" rows="2"></textarea></div>
        <button class="btn primary" id="apGo">Save</button>
      </div>`);
    $('apGo').onclick = async () => {
      try {
        const start = $('apS').value ? new Date($('apS').value).toISOString() : undefined;
        await api('/api/crm/appointments', { method: 'POST', body: { contactId: $('apC').value, start, accessNote: $('apA').value } });
        closeModal();
        viewCalendar();
      } catch (e) { toast(e.message); }
    };
  });
}

async function viewOpps() {
  const data = await api('/api/crm/opportunities');
  $('main').innerHTML = `<div class="board">${data.stages.map((s) => {
    const cards = data.opportunities.filter((o) => o.stage === s.id);
    return `<section class="lane" data-stage="${s.id}">
      <h3>${esc(s.label)} <span>${cards.length}</span></h3>
      <div class="cards" data-stage="${s.id}">
        ${cards.map((o) => `<article class="opp" draggable="true" data-id="${esc(o.id)}">
          <b>${esc(o.contact?.name || o.name)}</b>
          <small>${esc(o.propertyAddress || o.name)}</small>
        </article>`).join('')}
      </div>
    </section>`;
  }).join('')}</div>`;
  $('main').querySelectorAll('.opp').forEach((el) => {
    el.ondragstart = (e) => e.dataTransfer.setData('id', el.dataset.id);
    el.onclick = () => {
      const opp = data.opportunities.find((o) => o.id === el.dataset.id);
      if (opp?.contactId) location.hash = '#/contacts/' + opp.contactId;
    };
  });
  $('main').querySelectorAll('.cards').forEach((zone) => {
    zone.ondragover = (e) => e.preventDefault();
    zone.ondrop = async (e) => {
      e.preventDefault();
      const id = e.dataTransfer.getData('id');
      try {
        await api('/api/crm/opportunities/' + encodeURIComponent(id), { method: 'PATCH', body: { stage: zone.dataset.stage } });
        viewOpps();
      } catch (err) { toast(err.message); }
    };
  });
}

function origin() { return location.origin; }
function apiKey() { return window.__boot?.apiKey || 'YOUR_KEY'; }
function maskKey(k) {
  const s = String(k || '');
  if (s.length < 12) return 'YOUR_KEY';
  return s.slice(0, 4) + '…' + s.slice(-4);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); }
  catch { toast('Could not copy'); }
}
function curlProduce(req, ch, kind, reveal = false) {
  const key = reveal ? apiKey() : maskKey(apiKey());
  return `curl -s ${origin()}/api/v1/produce -H "Content-Type: application/json" -H "X-API-Key: ${key}" -d ${JSON.stringify(JSON.stringify({ request: req || 'commercial TPO Palatine plaza', channel: ch || 'instagram', kind: kind || 'png' }))}`;
}
function curlPublish(id, ch, reveal = false) {
  const key = reveal ? apiKey() : maskKey(apiKey());
  return `curl -s ${origin()}/api/v1/publish -H "Content-Type: application/json" -H "X-API-Key: ${key}" -d ${JSON.stringify(JSON.stringify({ assetId: id, channel: ch || 'instagram' }))}`;
}
function saveDraft() {
  const el = $('prodReq');
  if (el) state.prodReq = el.value;
}

function promptFieldsHtml(dir, empty = false, sel = null) {
  const byKey = Object.fromEntries((dir?.fields || []).map((f) => [f.key, f]));
  const filled = PROMPT_FIELDS.filter((f) => !empty && (byKey[f.key]?.custom || byKey[f.key]?.value)).length;
  const head = `<p class="st-filled">${empty ? 'Empty. They fill when you run Plan.' : `${filled} of ${PROMPT_FIELDS.length} fields written`}</p>`;
  const tools = (!empty && sel) ? `<div class="st-dock-ops">
    <button type="button" class="btn" id="btnRefreshDock">Refresh unlocked</button>
    <button type="button" class="btn" id="btnTakeDock">New take</button>
  </div>
  <p class="st-note">Keep a field you like. Refresh rewrites it. Another gives a different take. New take creates a new piece with a new angle.</p>` : '';
  return head + tools + PROMPT_GROUPS.map(([gid, _es, en]) => `
    <details class="st-prompt" ${empty ? '' : 'open'}>
      <summary>${esc(en)}</summary>
      ${PROMPT_FIELDS.filter((f) => f.group === gid).map((f) => {
        const row = byKey[f.key] || {};
        const val = empty ? '' : (row.value || '');
        const kept = (sel?.locks || []).includes(f.key);
        return `<div class="st-field ${kept ? 'is-kept' : ''}">
          <div class="st-field-head">
            <label for="pf_${f.key}">${esc(f.en[0])}</label>
            ${empty ? '' : fieldOpsHtml(f.key, sel)}
          </div>
          <textarea id="pf_${f.key}" rows="${f.rows || 2}" maxlength="${f.max || 1200}" placeholder="${esc(f.en[1])}">${esc(val)}</textarea>
        </div>`;
      }).join('')}
    </details>`).join('');
}

function collectPromptFields() {
  const fields = {};
  for (const f of PROMPT_FIELDS) fields[f.key] = $(`pf_${f.key}`)?.value || '';
  return fields;
}

async function constructAsset(sel, kind) {
  if (!sel) throw new Error('Run Plan first');
  await api(`/api/assets/${sel.id}/prompt`, { method: 'PATCH', body: { fields: collectPromptFields() } });
  return api(`/api/assets/${sel.id}/render`, {
    method: 'POST',
    body: { kind, referenceFileId: state.refFileId || '', provider: state.mktProvider || 'photoreal_ai' },
  });
}

function modeBarHtml() {
  const mode = state.mktMode === 'build' ? 'build' : 'plan';
  return `
    <div class="st-mode" role="tablist" aria-label="Plan or Build">
      <button type="button" class="${mode === 'plan' ? 'on' : ''}" data-mode="plan">Plan</button>
      <button type="button" class="${mode === 'build' ? 'on' : ''}" data-mode="build">Build</button>
    </div>
    <p class="st-sub">${mode === 'plan'
      ? 'Plan writes the 14 direction fields only. Read them, Keep what you like, then switch to Build.'
      : 'Build composes PNG/MP4 from the fields you already reviewed. It does not re-plan.'}</p>`;
}

function bindStudioRun(sel, kind) {
  const box = $('prodReq');
  if (box) box.addEventListener('input', saveDraft);
  const kindEl = $('prodKind');
  if (kindEl) kindEl.onchange = () => { state.mktKind = kindEl.value; };
  const prov = $('prodProvider');
  if (prov) prov.onchange = () => { state.mktProvider = prov.value; };
  const ref = $('refFile');
  if (ref) ref.onchange = async () => {
    const f = ref.files?.[0];
    if (!f) return;
    try {
      const data = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(f);
      });
      const out = await api('/api/files', { method: 'POST', body: { data, mime: f.type || 'image/jpeg', name: f.name } });
      state.refFileId = out.id;
      state.refUrl = out.url;
      state.refName = f.name;
      toast('Reference ready');
      saveDraft();
      viewMarketing();
    } catch (e) { toast(e.message); }
  };
  const clr = $('btnClrRef');
  if (clr) clr.onclick = async () => {
    const id = state.refFileId;
    state.refFileId = '';
    state.refUrl = '';
    state.refName = '';
    if (id) await api('/api/files/' + id, { method: 'DELETE' }).catch(() => {});
    saveDraft();
    viewMarketing();
  };
  $('main').querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => {
    saveDraft();
    state.mktMode = b.dataset.mode === 'build' ? 'build' : 'plan';
    viewMarketing();
  });
  const go = $('prodGo');
  if (!go) return;
  go.onclick = async () => {
    saveDraft();
    const mode = state.mktMode === 'build' ? 'build' : 'plan';
    const request = (state.prodReq || '').trim();
    const runKind = state.mktCh === 'youtube' ? 'mp4' : ($('prodKind')?.value || kind || state.mktKind);
    go.disabled = true;
    const idle = go.textContent;
    go.textContent = mode === 'plan' ? 'Planning… filling 14 fields' : 'Building… composing art';
    try {
      if (sel && mode === 'plan') {
        const instruction = request || sel.briefRequest || '';
        if (!instruction) {
          toast('Write the brief first');
          $('prodReq')?.focus();
          go.disabled = false;
          go.textContent = idle;
          return;
        }
        toast('Calling n8n Prompt Architect…');
        await saveCopy(sel, true).catch(() => {});
        const out = await api(`/api/assets/${sel.id}/architect`, { method: 'POST', body: { instruction } });
        state.mktMode = 'plan';
        setRail('d', true);
        toast(out.architect?.via === 'n8n'
          ? 'Plan ready · read the 14 fields, then switch to Build'
          : (out.architect?.via === 'engine' ? 'n8n missed · local fields ready — read them, then Build' : 'Prompt Architect did not write fields'));
        viewMarketing();
        requestAnimationFrame(() => $('main')?.querySelector('.st-dock, .st-composer')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
        return;
      }
      if (sel && mode === 'build') {
        const hasFields = !!(sel.promptSpec?.subject || sel.promptSpec?.headline || $('pf_subject')?.value);
        if (!hasFields) {
          toast('Run Plan first — read and keep the fields, then Build');
          state.mktMode = 'plan';
          setRail('d', true);
          viewMarketing();
          return;
        }
        await constructAsset(sel, runKind);
        toast('Piece built');
        goMkt(sel.id);
        return;
      }
      if (!request) {
        toast('Write the brief first');
        $('prodReq')?.focus();
        go.disabled = false;
        go.textContent = idle;
        return;
      }
      const out = await api('/api/desk/run', {
        method: 'POST',
        body: {
          request,
          channel: state.mktCh,
          kind: runKind,
          type: 'visual',
          mode,
          render: mode === 'plan' ? 'none' : undefined,
          startFresh: !sel,
          referenceFileId: state.refFileId || '',
          provider: state.mktProvider || 'photoreal_ai',
        },
      });
      if (!out.ok || !out.asset?.id) throw new Error(out.error || 'Run failed');
      if (mode === 'plan') {
        state.mktMode = 'plan';
        setRail('d', true);
        toast(out.architect?.via === 'n8n'
          ? 'Plan ready · read the 14 fields, then switch to Build'
          : 'Plan ready · local engine — read the fields, then Build');
      } else {
        toast('Piece built');
      }
      goMkt(out.asset.id);
    } catch (e) {
      toast(e.message);
      go.disabled = false;
      go.textContent = idle;
    }
  };
}

async function viewMarketing() {
  const [pack, cfg, eco, rev] = await Promise.all([
    api('/api/assets?limit=40'),
    api('/api/config').catch(() => ({ providers: [] })),
    api('/api/ecosystem').catch(() => ({ pills: [], week: { days: [] }, how: [] })),
    api('/api/network/review').catch(() => null),
  ]);
  const items = pack.assets || [];
  if (state.assetId && !items.some((a) => a.id === state.assetId)) state.assetId = '';
  const sel = state.fresh ? null : (items.find((a) => a.id === state.assetId) || null);
  if (sel) {
    state.assetId = sel.id;
    state.fresh = false;
    if (['instagram', 'tiktok', 'youtube'].includes(sel.channel)) state.mktCh = sel.channel;
  }
  const built = !!(sel && (sel.imageUrl || sel.videoUrl));
  const planned = !!(sel && !built);
  const mode = state.mktMode === 'build' ? 'build' : 'plan';
  const dir = sel ? await api(`/api/assets/${sel.id}/prompt`).catch(() => null) : null;
  const ch = state.mktCh;
  const kind = ch === 'youtube' ? 'mp4' : state.mktKind;
  const cap = sel ? (sel.captions?.[ch] || sel.memorable || sel.headline || '') : '';
  const enginePrompt = dir?.enginePrompt || sel?.enginePrompt || '';
  const filledN = PROMPT_FIELDS.filter((f) => {
    const row = (dir?.fields || []).find((x) => x.key === f.key);
    return row?.custom || row?.value;
  }).length;
  const mediaApis = (cfg.providers || []).filter((p) => (p.group === 'media' || p.kind === 'image') && p.connected);
  if (!mediaApis.some((p) => p.id === state.mktProvider)) state.mktProvider = 'photoreal_ai';
  const byId = Object.fromEntries(items.map((a) => [a.id, a]));
  const rails = railState();
  if (sel) {
    if (state.briefAssetId !== sel.id) {
      state.prodReq = sel.briefRequest || '';
      state.briefAssetId = sel.id;
    } else if (!state.prodReq && sel.briefRequest) state.prodReq = sel.briefRequest;
  } else {
    state.briefAssetId = '';
  }
  const chs = ['instagram', 'tiktok', 'youtube'].map((c) => `<button type="button" class="st-ch ${ch === c ? 'on' : ''}" data-ch="${c}">${c === 'instagram' ? 'Instagram' : c === 'tiktok' ? 'TikTok' : 'YouTube'}</button>`).join('');
  const kindSel = `<select id="prodKind"><option value="png" ${kind === 'png' ? 'selected' : ''}>PNG still</option><option value="mp4" ${kind === 'mp4' ? 'selected' : ''}>MP4 reel</option></select>`;
  const provSel = `<select id="prodProvider">${mediaApis.map((p) => `<option value="${esc(p.id)}" ${state.mktProvider === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
  const runLabel = mode === 'plan' ? 'Run plan' : 'Build piece';
  const refBlock = `
    <label>Jobsite reference</label>
    <label class="st-file">${state.refName ? esc(state.refName) : 'Choose image'}<input id="refFile" type="file" accept="image/*"></label>
    ${state.refUrl ? `<div class="st-ref"><img src="${esc(state.refUrl)}" alt=""><span>${esc(state.refName || 'reference')}</span><button type="button" class="btn ghost" id="btnClrRef">Remove</button></div>` : '<p class="st-note">Optional. A real photo of the roof.</p>'}`;
  const controls = `
    ${modeBarHtml()}
    <div class="st-chs">${chs}</div>
    <label>Brief</label>
    <textarea id="prodReq" rows="5" placeholder="TPO drain reel for facility directors. Real roof, no people, Palatine morning light.">${esc(state.prodReq || '')}</textarea>
    ${refBlock}
    <div class="st-create-row">
      ${kindSel}
      ${provSel}
    </div>
    <button class="btn primary st-create" id="prodGo">${runLabel}</button>
    <p class="st-note"><a href="#/connectors">Connectors</a> · ${mediaApis.filter((p) => !p.builtIn).length} extra connectors on</p>`;
  const reviewed = sel ? (rev?.pieces || []).find((p) => p.assetId === sel.id) : null;
  const recutReady = !!(reviewed && ((reviewed.issues || []).length || (rev?.ranked?.low || []).includes(sel?.id)));
  const recutBanner = sel?.recut ? `<div class="st-recut">
      <em>Recut from reviewer</em>
      <p>${esc(sel.recut.note || 'Notes are in the 14 fields and the brief.')}</p>
      <small>Build composes new art. The old post stays as a receipt. Approve again before the queue will take it.</small>
    </div>` : '';
  const workHtml = `
    <div class="st-composer">
      ${!sel ? `<p class="st-sub">${(eco.how || []).map((h) => `<b>${esc(h.step === 'Automate' ? 'Install minds' : h.step)}</b>`).join(' · ') || 'Plan · Build · Approve · Posting queue'}</p>
        <p class="st-note">Approve a piece, add it to the posting queue, then turn the queue on when you want live posts. Install minds only puts the n8n team on this book.</p>` : ''}
      ${recutBanner}
      ${architectBannerHtml(sel)}
      <div class="st-kicker">${sel?.recut ? 'Recut' : planned ? 'Plan ready' : built ? 'Rebuild' : 'New piece'}</div>
      <h2>${sel ? (sel.recut ? 'Rebuild with reviewer notes' : built ? 'Rebuild this piece' : 'Finish the plan') : 'What do you want to make?'}</h2>
      ${sel && !built ? `<div class="st-summary">${esc(sel.memorable || sel.headline || `${filledN} of 14 fields written. Select Build to compose art.`)}</div>` : ''}
      ${controls}
      ${sel ? `<div class="st-field-head">
        <label>Caption · ${esc(ch)}</label>
        <span class="st-field-ops">
          <button type="button" data-cap="refresh" title="Rewrite this caption">Refresh</button>
          <button type="button" data-cap="another" title="A different caption">Another</button>
          <button type="button" data-cap="undo" ${(sel.history || {})[capKeyOf(ch)] ? '' : 'disabled'} title="Restore the last caption">Undo</button>
        </span>
      </div>
      <textarea id="capBody" rows="5">${esc(cap)}</textarea>` : ''}
      ${recutReady && !sel?.recut ? `<button type="button" class="btn ghost st-recut-go" id="btnRecutHere">Rebuild with these notes</button>` : ''}
    </div>`;
  $('main').innerHTML = `
    <div class="studio ${rails.q ? '' : 'q-off'} ${rails.d ? '' : 'd-off'}">
      <aside class="st-queue">
        <div class="st-kicker">Library</div>
        <h2>Pieces</h2>
        <p class="st-sub">Instagram · TikTok · YouTube</p>
        <button class="btn primary" id="btnNewPrompt">New piece</button>
        <button class="btn ghost" id="btnQueue">Posting queue</button>
        <button class="btn ghost" id="btnAutomate">Install minds</button>
        ${ecoPillsHtml(eco)}
        <p class="st-note">Plan → Build → Approve → Posting queue. Install minds puts the n8n team on this book. Nothing live-posts until you turn the queue on.</p>
        ${items.map((a) => `
          <button type="button" class="st-item ${a.id === sel?.id ? 'on' : ''}" data-pick="${esc(a.id)}">
            <span class="st-thumb">${thumbHtml(a)}</span>
            <span><b>${esc(a.title)}</b><small>${esc(statusLabel(a.status))} · ${esc(chLabel(a.channel))}</small></span>
          </button>`).join('') || '<p class="empty">No pieces yet. New prompt.</p>'}
      </aside>
      <section class="st-stage">
        ${stageBarHtml(sel ? sel.title : 'This week')}
        ${sel ? pieceMediaHtml(sel, dir) : weekHtml(eco.week, '', byId)}
        ${pieceActionsHtml(sel, built)}
        ${sel ? thinkHtml(eco, sel) : ''}
        ${workHtml}
      </section>
      <aside class="st-dock">
        <div class="st-kicker">${planned ? 'Plan · 14 fields' : sel ? '14 fields' : '14 fields · fill on Plan'}</div>
        ${promptFieldsHtml(dir, !sel, sel)}
        ${enginePrompt ? `<details class="st-prompt"><summary>Prompt that makes the photo</summary><pre class="st-engine">${esc(enginePrompt)}</pre></details>` : ''}
        ${sel ? `
          ${built ? `<div class="st-actions">
            <button class="btn" id="btnToQ" ${sel.approved && !sel.discarded && !sel.queued ? '' : 'disabled'}>Add to posting queue</button>
            <button class="btn primary" id="btnPub" ${sel.approved && !sel.discarded ? '' : 'disabled'}>Publish ${esc(ch)}</button>
            <button class="btn" id="btnCrm" ${sel.approved && !sel.discarded ? '' : 'disabled'}>To CRM</button>
          </div>
          <p class="st-note">${sel.discarded ? 'Discarded. It will not post.' : sel.queued ? 'In the posting queue. Open Posting queue to set the timer.' : sel.approved ? 'Approved. Add it to the posting queue, or publish now.' : 'Approve, discard, save copy, or delete sit under the photo — they stay on screen if you hide these fields.'}</p>
          <button class="btn ghost" id="btnCopyPub">Copy curl for this piece</button>` : `<p class="st-note">This plan has no art yet. Switch to Build and press Build piece. Approve and delete sit under the title.</p>`}
        ` : ''}
      </aside>
    </div>`;
  $('main').querySelectorAll('[data-pick]').forEach((b) => b.onclick = () => {
    saveDraft();
    goMkt(b.dataset.pick);
  });
  $('main').querySelectorAll('[data-ch]').forEach((b) => b.onclick = () => {
    saveDraft();
    state.mktCh = b.dataset.ch;
    if (state.mktCh === 'youtube') state.mktKind = 'mp4';
    viewMarketing();
  });
  $('btnNewPrompt').onclick = () => {
    saveDraft();
    state.mktMode = 'plan';
    goMkt('');
  };
  const bq = $('btnQueue');
  if (bq) bq.onclick = () => { saveDraft(); goQueue(); };
  const ba = $('btnAutomate');
  if (ba) ba.onclick = () => runAutomate(ba);
  bindStudioRun(sel, kind);
  const capEl = $('capBody');
  if (capEl && sel) capEl.addEventListener('change', () => saveCopy(sel, true).catch(() => {}));
  const zoom = $('btnZoom');
  if (zoom && sel) zoom.onclick = () => openZoom(sel);
  const zoomBar = $('btnZoomBar');
  if (zoomBar && sel) zoomBar.onclick = () => openZoom(sel);
  const saveBtn = $('btnSaveCopy');
  if (saveBtn && sel) saveBtn.onclick = async () => {
    saveBtn.disabled = true;
    try { await saveCopy(sel); viewMarketing(); }
    catch (err) { toast(err.message); saveBtn.disabled = false; }
  };
  const archBtn = $('btnArchitect');
  if (archBtn && sel) archBtn.onclick = async () => {
    saveDraft();
    if (!(state.prodReq || '').trim()) { toast('Write the brief first'); $('prodReq')?.focus(); return; }
    try { await runMktArchitect(sel, { intent: 'plan' }, archBtn, 'Prompt Architect…'); }
    catch (err) { toast(err.message); archBtn.disabled = false; archBtn.textContent = 'Run Prompt Architect'; }
  };
  const bindTake = (el) => {
    if (!el || !sel) return;
    el.onclick = async () => {
      saveDraft();
      if (!(state.prodReq || '').trim()) { toast('Write the brief first'); $('prodReq')?.focus(); return; }
      el.disabled = true;
      el.textContent = 'New take…';
      try {
        await saveCopy(sel, true).catch(() => {});
        const out = await api(`/api/assets/${sel.id}/take`, { method: 'POST', body: { instruction: (state.prodReq || '').trim() } });
        toast(out.architect?.via === 'n8n' ? 'New take · Prompt Architect (n8n)' : 'New take ready');
        if (out.asset?.id) goMkt(out.asset.id);
        else viewMarketing();
      } catch (err) { toast(err.message); el.disabled = false; el.textContent = 'New take'; }
    };
  };
  bindTake($('btnNewTake'));
  bindTake($('btnTakeDock'));
  bindTake($('btnTakeHero'));
  const composeHero = $('btnComposeHero');
  if (composeHero && sel) composeHero.onclick = async () => {
    const hasFields = !!(sel.promptSpec?.subject || sel.promptSpec?.headline || dir?.fields?.subject);
    if (!hasFields) {
      toast('Read the plan fields first. Run Plan, then Build.');
      state.mktMode = 'plan';
      setRail('d', true);
      viewMarketing();
      return;
    }
    composeHero.disabled = true;
    composeHero.textContent = 'Building…';
    state.mktMode = 'build';
    toast('Composing from the fields you reviewed…');
    try {
      await constructAsset(sel, kind);
      toast('Piece built');
      goMkt(sel.id);
    } catch (err) { toast(err.message); composeHero.disabled = false; composeHero.textContent = 'Build this design'; }
  };
  const gateBtn = $('btnGate');
  if (gateBtn && sel) gateBtn.onclick = async () => {
    gateBtn.disabled = true;
    gateBtn.textContent = 'Auditing…';
    try {
      const out = await api('/api/n8n/gate', { method: 'POST', body: { assetId: sel.id } });
      toast(out.gate?.ok ? `Quality gate ${out.gate.score}/100` : (out.gate?.issues?.[0]?.label || 'Gate blocked'));
      viewMarketing();
    } catch (err) { toast(err.message); gateBtn.disabled = false; gateBtn.textContent = 'Quality gate'; }
  };
  const bindRefreshPlan = (el) => {
    if (!el || !sel) return;
    el.onclick = async () => {
      try { await runMktArchitect(sel, { intent: 'refresh' }, el, 'Refreshing…'); }
      catch (err) { toast(err.message); el.disabled = false; }
    };
  };
  bindRefreshPlan($('btnRefreshPlan'));
  bindRefreshPlan($('btnRefreshDock'));
  $('main').querySelectorAll('[data-keep]').forEach((b) => {
    b.onclick = async () => {
      try {
        const key = b.dataset.keep;
        const on = !b.classList.contains('on');
        await api(`/api/assets/${sel.id}`, { method: 'PATCH', body: { lock: key, on } });
        toast(on ? `Kept ${key}` : `Unlocked ${key}`);
        viewMarketing();
      } catch (err) { toast(err.message); }
    };
  });
  $('main').querySelectorAll('[data-refresh]').forEach((b) => {
    b.onclick = async () => {
      try { await runMktArchitect(sel, { intent: 'field', keys: [b.dataset.refresh] }, b, '…'); }
      catch (err) { toast(err.message); b.disabled = false; }
    };
  });
  $('main').querySelectorAll('[data-another]').forEach((b) => {
    b.onclick = async () => {
      try { await runMktArchitect(sel, { intent: 'field', keys: [b.dataset.another], another: true }, b, '…'); }
      catch (err) { toast(err.message); b.disabled = false; }
    };
  });
  $('main').querySelectorAll('[data-undo]').forEach((b) => {
    b.onclick = async () => {
      try {
        await api(`/api/assets/${sel.id}`, { method: 'PATCH', body: { undo: b.dataset.undo } });
        toast('Restored');
        viewMarketing();
      } catch (err) { toast(err.message); }
    };
  });
  $('main').querySelectorAll('[data-cap]').forEach((b) => {
    b.onclick = async () => {
      const op = b.dataset.cap;
      try {
        if (op === 'undo') {
          await api(`/api/assets/${sel.id}`, { method: 'PATCH', body: { undo: capKeyOf(state.mktCh) } });
          toast('Caption restored');
          viewMarketing();
          return;
        }
        b.disabled = true;
        await saveCopy(sel, true).catch(() => {});
        const out = await api(`/api/assets/${sel.id}/copy`, { method: 'POST', body: { another: op === 'another', channel: state.mktCh } });
        toast(out.copy?.ok ? (op === 'another' ? 'Another caption' : 'Caption refreshed') : (out.copy?.error || 'Caption did not rewrite'));
        viewMarketing();
      } catch (err) { toast(err.message); b.disabled = false; }
    };
  });
  const ap = $('btnAp');
  if (ap) ap.onclick = async () => {
    try {
      await saveCopy(sel, true).catch(() => {});
      await api(`/api/assets/${sel.id}/approve`, { method: 'POST', body: { approver: 'Polar' } });
      toast('Approved');
      viewMarketing();
    } catch (err) { toast(err.message); }
  };
  const disc = $('btnDisc');
  if (disc) disc.onclick = async () => {
    try {
      await api(`/api/assets/${sel.id}/approve`, { method: 'POST', body: { approver: 'Polar', decision: 'discarded' } });
      toast('Discarded');
      viewMarketing();
    } catch (err) { toast(err.message); }
  };
  const toQ = $('btnToQ');
  if (toQ) toQ.onclick = async () => {
    try {
      await api('/api/queue', { method: 'POST', body: { add: { assetId: sel.id, channel: state.mktCh, caption: $('capBody')?.value || '' } } });
      toast('Added to the posting queue');
      goQueue();
    } catch (err) { toast(err.message); }
  };
  const pub = $('btnPub');
  if (pub) pub.onclick = async () => {
    try {
      const out = await api('/api/launch/publish', { method: 'POST', body: { assetId: sel.id, channel: state.mktCh, caption: $('capBody')?.value } });
      toast(out.detail || out.status);
      viewMarketing();
    } catch (err) { toast(err.message); }
  };
  const crm = $('btnCrm');
  if (crm) crm.onclick = async () => {
    try {
      const out = await api('/api/launch/crm', { method: 'POST', body: { assetId: sel.id } });
      toast(out.detail || 'On the CRM spine');
      if (out.crm?.contactId) location.hash = '#/contacts/' + out.crm.contactId;
    } catch (err) { toast(err.message); }
  };
  const del = $('btnDel');
  if (del) del.onclick = () => {
    openModal(`
      <h2>Delete this ${planned ? 'plan' : 'piece'}?</h2>
      <p class="muted">${esc(sel.title || sel.id)}</p>
      <div class="outcomes">
        <button class="btn danger" id="delYes">Delete</button>
        <button class="btn" id="delNo">Keep</button>
      </div>`);
    $('delNo').onclick = closeModal;
    $('delYes').onclick = async () => {
      try {
        await api(`/api/assets/${sel.id}`, { method: 'DELETE' });
        closeModal();
        toast(planned ? 'Plan deleted' : 'Piece deleted');
        goMkt('');
      } catch (err) { toast(err.message); }
    };
  };
  const cp = $('btnCopyPub');
  if (cp) cp.onclick = () => copyText(curlPublish(sel.id, state.mktCh, true));
  const recutHere = $('btnRecutHere');
  if (recutHere && sel) recutHere.onclick = async () => {
    recutHere.disabled = true;
    try {
      await recutPiece(sel.id, reviewed?.issues || [], (rev?.ranked?.low || []).includes(sel.id));
    } catch (err) { toast(err.message); recutHere.disabled = false; }
  };
  bindRails($('main').querySelector('.studio'));
  if (!sel) queueMicrotask(() => $('prodReq')?.focus());
}

async function viewPostingQueue() {
  stopQueuePoll();
  const [q, eco] = await Promise.all([
    api('/api/queue'),
    api('/api/ecosystem').catch(() => ({ pills: [], week: { days: [] } })),
  ]);
  const presets = [30, 60, 120, 240, 360, 480, 720, 1440];
  const startVal = isoToChicagoLocal(q.startAt);
  const fila = q.fila || [];
  const ready = q.ready || [];
  const discarded = q.discarded || [];
  const next = q.next;
  const counts = q.counts || {};
  const n8nOk = !!q.n8n?.publish;
  const chName = (c) => c === 'tiktok' ? 'TikTok' : c === 'youtube' ? 'YouTube' : 'Instagram';
  const badge = (st) => {
    if (st === 'posted') return 'posted';
    if (st === 'failed' || st === 'blocked') return 'failed';
    if (st === 'publishing') return 'live';
    return 'queued';
  };
  const dueLine = (row) => {
    if (row.status === 'posted') return row.postedAt ? `Posted ${fmtWhen(row.postedAt)}` : 'Posted';
    if (row.dueAt || (row.date && row.time)) return `${row.date || ''} ${row.time || ''}`.trim() + ' CT';
    return 'Waiting for timer';
  };
  const rails = railState();
  const byId = {};
  for (const a of ready.concat(discarded)) if (a?.id) byId[a.id] = a;
  for (const row of fila) if (row?.assetId) byId[row.assetId] = { id: row.assetId, ...row };
  $('main').innerHTML = `
    <div class="studio pq ${rails.q ? '' : 'q-off'} ${rails.d ? '' : 'd-off'}">
      <aside class="st-queue">
        <div class="st-kicker">Approved · not in line</div>
        <h2>Ready</h2>
        <p class="st-sub">${counts.ready || 0} can join the line · ${counts.discarded || 0} discarded</p>
        <button class="btn primary" id="btnAddAll" ${ready.length ? '' : 'disabled'}>Add all approved</button>
        <button class="btn ghost" id="btnAutomate">Install minds</button>
        <button class="btn ghost" id="btnBackMkt">Back to pieces</button>
        ${ecoPillsHtml(eco)}
        ${ready.map((a) => `
          <div class="st-item pq-ready">
            <button type="button" class="st-item-go" data-pick="${esc(a.id)}">
              <span class="st-thumb">${a.imageUrl ? `<img src="${esc(a.imageUrl)}" alt="">` : (a.videoUrl ? '<i class="pq-vid"></i>' : '')}</span>
              <span><b>${esc(a.title)}</b><small>${esc(chName(a.channel))} · ${esc(a.status)}</small></span>
            </button>
            <span class="pq-mini">
              <button type="button" class="btn" data-add="${esc(a.id)}" data-ch="${esc(a.channel)}">Add</button>
              <button type="button" class="btn" data-disc="${esc(a.id)}">Discard</button>
            </span>
          </div>`).join('') || (discarded.length ? '' : '<p class="empty">Approve a piece first, then add it here.</p>')}
        ${discarded.length ? `<div class="st-kicker pq-disc-k">Discarded</div>` : ''}
        ${discarded.map((a) => `
          <button type="button" class="st-item pq-dead" data-pick="${esc(a.id)}">
            <span class="st-thumb">${a.imageUrl ? `<img src="${esc(a.imageUrl)}" alt="">` : ''}</span>
            <span><b>${esc(a.title)}</b><small>Will not post</small></span>
          </button>`).join('')}
      </aside>
      <section class="st-stage">
        ${stageBarHtml('Posting queue')}
        <div class="pq-stage">
          <div class="st-kicker">In line · America/Chicago</div>
          <h2>${fila.length ? `${fila.length} in line` : 'Posting queue'}</h2>
          <p class="st-sub">${q.on ? `<b>On</b> · posting ${intervalLabel(q.intervalMinutes)}` : `<b>Off</b> · set the timer, then turn it on`} · ${counts.posted || 0} posted${next ? ` · next ${esc((next.date || '') + ' ' + (next.time || ''))} CT` : ''}</p>
          ${weekHtml(eco.week, next?.assetId, byId)}
          <ol class="pq-fila">
            ${fila.map((row, i) => `
              <li class="pq-row ${row.status === 'posted' ? 'is-posted' : ''} ${next && next.assetId === row.assetId ? 'is-next' : ''}">
                <em>${String(i + 1).padStart(2, '0')}</em>
                <span class="st-thumb">${row.imageUrl ? `<img src="${esc(row.imageUrl)}" alt="">` : (row.videoUrl ? '<i class="pq-vid"></i>' : '')}</span>
                <span class="pq-meta">
                  <b>${esc(row.title)}</b>
                  <small>${esc(chName(row.channel))} · ${esc(dueLine(row))}${row.note ? ' · ' + esc(row.note) : ''}</small>
                </span>
                <span class="pq-badge ${badge(row.status)}">${esc(row.status === 'published' ? 'posted' : row.status)}</span>
                ${row.status === 'posted' || row.status === 'publishing' ? '' : `
                  <span class="pq-move">
                    <button type="button" data-up="${esc(row.assetId)}" ${i === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" data-dn="${esc(row.assetId)}" ${i === fila.length - 1 ? 'disabled' : ''}>↓</button>
                    <button type="button" data-rm="${esc(row.assetId)}">Remove</button>
                  </span>`}
              </li>`).join('') || '<li class="pq-empty">No videos in line. Add approved pieces from the left.</li>'}
          </ol>
        </div>
      </section>
      <aside class="st-dock">
        <div class="st-kicker">Timer · n8n</div>
        <h2 class="pq-dock-h">${q.on ? 'Queue is on' : 'Set the cadence'}</h2>
        <p class="st-note">Studio holds the clock in Chicago time. Turning on arms the n8n Publish Router and posts the next due piece on this interval.</p>
        <label>Interval</label>
        <div class="pq-presets">
          ${presets.map((m) => `<button type="button" class="pq-pre ${Number(q.intervalMinutes) === m ? 'on' : ''}" data-mins="${m}">${m < 60 ? m + 'm' : m % 1440 === 0 ? (m / 1440) + 'd' : (m / 60) + 'h'}</button>`).join('')}
        </div>
        <label>Minutes</label>
        <input id="qMins" type="number" min="5" max="1440" step="5" value="${esc(q.intervalMinutes)}">
        <label>First post (Chicago)</label>
        <input id="qStart" type="datetime-local" value="${esc(startVal)}">
        <p class="pq-n8n ${n8nOk ? 'ok' : 'warn'}">${n8nOk ? 'n8n Publish Router is connected. Posts go through that webhook.' : 'n8n Publish Router is not connected. Connect it under Connectors before live posts will land.'}</p>
        <div class="st-actions">
          <button class="btn primary" id="btnArm">${q.on ? 'Pause queue' : 'Turn on'}</button>
          <button class="btn" id="btnSaveQ">Save timer</button>
          <button class="btn" id="btnTick">Post due now</button>
        </div>
        <p class="st-note">${q.on ? 'Leave this on. The fila posts one by one. Posted pieces stay marked.' : 'Nothing posts until you turn it on.'}</p>
      </aside>
    </div>`;

  const readTimer = () => ({
    intervalMinutes: Number($('qMins')?.value) || 240,
    startAt: $('qStart')?.value || '',
  });
  const apply = async (body, msg) => {
    try {
      await api('/api/queue', { method: 'POST', body });
      if (msg) toast(msg);
      viewPostingQueue();
    } catch (err) { toast(err.message); }
  };

  $('btnBackMkt').onclick = () => goMkt('');
  const bAuto = $('btnAutomate');
  if (bAuto) bAuto.onclick = () => runAutomate(bAuto);
  const addAll = $('btnAddAll');
  if (addAll) addAll.onclick = () => apply({ addAllApproved: true, ...readTimer() }, `${ready.length} added to the line`);
  $('main').querySelectorAll('[data-pick]').forEach((b) => {
    b.onclick = () => goMkt(b.dataset.pick);
  });
  $('main').querySelectorAll('[data-add]').forEach((b) => {
    b.onclick = () => apply({ add: { assetId: b.dataset.add, channel: b.dataset.ch }, ...readTimer() }, 'Added to the line');
  });
  $('main').querySelectorAll('[data-disc]').forEach((b) => {
    b.onclick = async () => {
      try {
        await api(`/api/assets/${b.dataset.disc}/approve`, { method: 'POST', body: { approver: 'Polar', decision: 'discarded' } });
        toast('Discarded');
        viewPostingQueue();
      } catch (err) { toast(err.message); }
    };
  });
  $('main').querySelectorAll('[data-up]').forEach((b) => {
    b.onclick = () => apply({ move: { assetId: b.dataset.up, dir: 'up' }, ...readTimer() });
  });
  $('main').querySelectorAll('[data-dn]').forEach((b) => {
    b.onclick = () => apply({ move: { assetId: b.dataset.dn, dir: 'down' }, ...readTimer() });
  });
  $('main').querySelectorAll('[data-rm]').forEach((b) => {
    b.onclick = () => apply({ removeAssetId: b.dataset.rm, ...readTimer() }, 'Removed from the line');
  });
  $('main').querySelectorAll('[data-mins]').forEach((b) => {
    b.onclick = () => {
      $('qMins').value = b.dataset.mins;
      apply({ intervalMinutes: Number(b.dataset.mins), startAt: $('qStart').value }, `Timer ${intervalLabel(b.dataset.mins)}`);
    };
  });
  $('btnSaveQ').onclick = () => apply({ ...readTimer() }, 'Timer saved');
  $('btnArm').onclick = () => {
    if (!q.on && !fila.filter((x) => x.status === 'scheduled' || x.status === 'publishing').length && !ready.length && !fila.length) {
      toast('Add approved pieces first');
      return;
    }
    apply({ ...readTimer(), on: !q.on }, q.on ? 'Queue paused' : 'Queue on · n8n armed');
  };
  $('btnTick').onclick = async () => {
    try {
      await api('/api/queue', { method: 'POST', body: readTimer() });
      const out = await api('/api/launch/due', { method: 'POST' });
      toast(out.next ? `Next ${out.next.title || ''} at ${(out.next.date || '')} ${(out.next.time || '')} CT` : (out.counts?.posted ? 'Due items posted' : 'Nothing due yet'));
      viewPostingQueue();
    } catch (err) { toast(err.message); }
  };

  bindRails($('main').querySelector('.studio'));

  if (q.on) {
    queuePoll = setInterval(() => {
      const a = document.activeElement;
      if (a && (a.id === 'qMins' || a.id === 'qStart')) return;
      viewPostingQueue();
    }, 20000);
  }
}

function plannerReadPrefs() {
  const dayKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const channels = {
    instagram: !!$('plChIg')?.checked,
    tiktok: !!$('plChTt')?.checked,
    youtube: !!$('plChYt')?.checked,
  };
  const days = {};
  for (const d of dayKeys) days[d] = !!$(`plDay_${d}`)?.checked;
  return {
    channels,
    days,
    hours: { start: $('plStart')?.value || '08:00', end: $('plEnd')?.value || '17:00' },
    media: $('plMedia')?.value || 'both',
    postsPerWeek: Number($('plCount')?.value) || 5,
    reviewHours: Number($('plReview')?.value) || 48,
    requireGate: !!$('plGate')?.checked,
    brief: $('plBrief')?.value || '',
  };
}

function plannerPanelHtml(plan) {
  const prefs = plan?.prefs || {};
  const live = plan?.live || {};
  const counts = live.counts || {};
  const chQ = live.channelsQueued || {};
  const days = prefs.days || {};
  const ch = prefs.channels || {};
  const proposal = plan?.proposal || prefs.lastProposal || null;
  const slots = proposal?.slots || [];
  const ocr = live.ocr || {};
  const dayMeta = [
    ['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'],
    ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun'],
  ];
  return `
    <section class="pl-desk" id="plannerDesk">
      <div class="pl-live" id="plLive">
        <div class="pl-stat"><span>Queue</span><b class="${live.queueOn ? 'on' : 'off'}">${live.queueOn ? 'On' : 'Off'}</b></div>
        <div class="pl-stat"><span>Ready</span><b>${counts.ready || 0}</b></div>
        <div class="pl-stat"><span>In line</span><b>${counts.queued || 0}</b></div>
        <div class="pl-stat"><span>Posted</span><b>${counts.posted || 0}</b></div>
        <div class="pl-stat"><span>IG / TT / YT</span><b>${chQ.instagram || 0} · ${chQ.tiktok || 0} · ${chQ.youtube || 0}</b></div>
        <div class="pl-stat"><span>Sentiment</span><b>${esc(live.sentiment || 'unavailable')}</b></div>
        <div class="pl-stat"><span>Next</span><b>${live.next ? esc(`${live.next.date || ''} ${live.next.time || ''}`.trim() + ' CT') : '—'}</b></div>
        <div class="pl-stat"><span>OCR</span><b class="${ocr.installed ? 'on' : 'off'}">${ocr.installed ? 'Tesseract on' : 'Brightness only'}</b></div>
      </div>
      <div class="pl-grid">
        <div class="pl-card">
          <div class="st-kicker">AI automation planner</div>
          <h3>Plan the week with the minds</h3>
          <p class="st-note">Pick channels, media, days and Chicago hours. Generate a plan — Studio lines approved pieces into the queue. Queue stays <b>Off</b> until you turn it on.</p>
          <label>Brief for the planner</label>
          <textarea id="plBrief" rows="2" placeholder="Facility directors, drain rings before freeze, no storm hype…">${esc(prefs.brief || '')}</textarea>
          <div class="pl-row">
            <label class="pl-check"><input type="checkbox" id="plChIg" ${ch.instagram !== false ? 'checked' : ''}> Instagram</label>
            <label class="pl-check"><input type="checkbox" id="plChTt" ${ch.tiktok !== false ? 'checked' : ''}> TikTok</label>
            <label class="pl-check"><input type="checkbox" id="plChYt" ${ch.youtube !== false ? 'checked' : ''}> YouTube</label>
          </div>
          <div class="pl-row pl-days">
            ${dayMeta.map(([k, l]) => `<label class="pl-check"><input type="checkbox" id="plDay_${k}" ${days[k] !== false ? 'checked' : ''}> ${l}</label>`).join('')}
          </div>
          <div class="pl-row pl-times">
            <label>From <input id="plStart" type="time" value="${esc(prefs.hours?.start || '08:00')}"></label>
            <label>To <input id="plEnd" type="time" value="${esc(prefs.hours?.end || '17:00')}"></label>
            <label>Media
              <select id="plMedia">
                <option value="both" ${prefs.media === 'both' ? 'selected' : ''}>Stills + reels</option>
                <option value="still" ${prefs.media === 'still' ? 'selected' : ''}>Stills only</option>
                <option value="reel" ${prefs.media === 'reel' ? 'selected' : ''}>Reels only</option>
              </select>
            </label>
            <label>Posts / week <input id="plCount" type="number" min="1" max="14" value="${esc(prefs.postsPerWeek || 5)}"></label>
          </div>
          <div class="pl-row pl-times">
            <label>Review after (hours) <input id="plReview" type="number" min="6" max="168" step="6" value="${esc(prefs.reviewHours || 48)}"></label>
            <label class="pl-check"><input type="checkbox" id="plGate" ${prefs.requireGate !== false ? 'checked' : ''}> Only gate-passed pieces</label>
          </div>
          <div class="st-actions pl-actions">
            <button class="btn" id="plSave">Save settings</button>
            <button class="btn primary" id="plPropose">Generate plan with AI</button>
            <button class="btn" id="plApply" ${slots.length ? '' : 'disabled'}>Apply slots to queue</button>
            <button class="btn ghost" id="plOpenQueue">Posting queue · timer</button>
          </div>
          <p class="st-note" id="plNote">${esc(proposal?.note || live.reviewNote || 'Live counts refresh while this page is open.')}</p>
        </div>
        <div class="pl-card">
          <div class="st-kicker">Timer · revision · OCR</div>
          <h3>${live.queueOn ? 'Queue is on' : 'Cadence stays Off by default'}</h3>
          <p class="st-note">Interval ${esc(intervalLabel(live.intervalMinutes || 240))} · first ${live.startAt ? esc(fmtWhen(live.startAt)) : 'not set'} · Publish Router ${live.publishRouter ? 'connected' : 'not connected'} · DeepSeek ${live.deepseek ? 'on' : 'off'}</p>
          <label>Interval (minutes)</label>
          <input id="plMins" type="number" min="5" max="1440" step="5" value="${esc(live.intervalMinutes || 240)}">
          <label>First post (Chicago)</label>
          <input id="plQStart" type="datetime-local" value="${esc(isoToChicagoLocal(live.startAt))}">
          <div class="st-actions pl-actions">
            <button class="btn" id="plSaveTimer">Save timer</button>
            <button class="btn ${live.queueOn ? '' : 'primary'}" id="plArm">${live.queueOn ? 'Pause queue' : 'Turn queue on'}</button>
            <button class="btn ghost" id="plReviewNow">Refresh posted data</button>
          </div>
          <p class="st-note ${ocr.installed ? 'ok' : 'warn'}">${esc(ocr.note || '')}</p>
          <div class="st-kicker">Sight on recent pieces</div>
          ${(plan?.gates || []).slice(0, 4).map((g) => `
            <button type="button" class="pl-gate" data-gate="${esc(g.id)}">
              <b>${esc(g.title)}</b>
              <small>Gate ${g.gate?.score ?? '—'} · ${g.gate?.ocr ? `OCR “${esc(String(g.gate.ocr).slice(0, 48))}”` : (g.gate?.ocrMiss ? 'OCR missing' : `brightness ${g.gate?.brightness ?? '—'}`)}</small>
            </button>`).join('') || '<p class="empty">Run Quality gate on a piece to see OCR here.</p>'}
          <div class="st-kicker">Posted / sentiment</div>
          <p class="st-note">${esc(live.reviewNote || '')}${live.reviewAt ? ` · ${esc(fmtWhen(live.reviewAt))}` : ''}</p>
          ${(live.reviewPieces || []).slice(0, 3).map((p) => `<div class="row"><span>${esc(p.title || p.id)} · ${esc(p.channel || '')}</span><small>${p.views != null ? p.views + ' views' : (p.score != null ? 'score ' + p.score : '—')}</small></div>`).join('') || '<p class="empty">Nothing scored yet. Refresh after real posts.</p>'}
        </div>
        <div class="pl-card pl-slots">
          <div class="st-kicker">Proposed slots ${proposal?.via ? `· ${esc(proposal.via)}` : ''}${proposal?.at ? ` · ${esc(fmtWhen(proposal.at))}` : ''}</div>
          <h3>${slots.length ? `${slots.length} posts planned` : 'No plan yet'}</h3>
          <div class="pl-slot-list" id="plSlotList">
            ${slots.map((s, i) => `
              <label class="pl-slot">
                <input type="checkbox" data-slot="${i}" checked>
                <span class="st-thumb">${s.imageUrl ? `<img src="${esc(s.imageUrl)}" alt="">` : ''}</span>
                <span>
                  <em>${esc((s.channel || '').toUpperCase())} · ${esc(s.ymd || '')} ${esc(s.hm || '')} CT · ${esc(s.media || '')}</em>
                  <b>${esc(s.title || s.assetId)}</b>
                  <small>${esc(s.why || '')}</small>
                </span>
              </label>`).join('') || '<p class="empty">Generate a plan to choose days, hours, and channels.</p>'}
          </div>
          <div class="st-kicker">Pool · approved media</div>
          <div class="pl-pool">
            ${(plan?.pool || []).slice(0, 8).map((a) => `
              <button type="button" class="pl-pool-item" data-pool="${esc(a.id)}">
                <span class="st-thumb">${a.imageUrl ? `<img src="${esc(a.imageUrl)}" alt="">` : (a.videoUrl ? '<i class="pq-vid"></i>' : '')}</span>
                <span><b>${esc(a.title)}</b><small>${esc(a.media)} · gate ${a.gate?.score ?? '—'}</small></span>
              </button>`).join('') || '<p class="empty">Approve pieces in Marketing first.</p>'}
          </div>
        </div>
      </div>
    </section>`;
}

async function viewAutomation() {
  const [eco, plan] = await Promise.all([
    api('/api/ecosystem').catch((e) => ({ error: e.message, minds: [], pills: [], memory: [], thinking: [], database: {}, mcp: {}, n8n: {} })),
    api('/api/automation/planner').catch(() => ({ prefs: {}, live: {}, pool: [], gates: [], proposal: null })),
  ]);
  paintN8n(eco.n8n || {});
  const minds = eco.minds || [];
  const live = minds.filter((m) => m.id);
  if (!state.wfId || !live.some((m) => m.id === state.wfId)) {
    state.wfId = (minds.find((m) => m.key === 'orchestrator' && m.id) || live.find((m) => m.active) || live[0] || {}).id || '';
  }
  const pick = minds.find((m) => m.id === state.wfId) || minds[0] || null;
  const editor = pick?.id ? `${pick.editorUrl}${pick.editorUrl.includes('?') ? '&' : '?'}embed=1` : '/n8n-live/?embed=1';
  const runsUrl = pick?.id ? `/n8n-live/workflow/${encodeURIComponent(pick.id)}/executions?embed=1` : editor;
  const frame = state.n8nTab === 'runs' ? runsUrl : editor;
  const ex = pick?.id ? await api('/api/n8n/executions?workflowId=' + encodeURIComponent(pick.id)).catch(() => ({ executions: [] })) : { executions: [] };
  const db = eco.database || {};
  const missing = minds.filter((m) => !m.installed).length;
  $('main').innerHTML = `
    <div class="minds-desk has-planner">
      <header class="minds-top">
        <div>
          <div class="st-kicker">Supreme Roofing · n8n tag supreme-roofing</div>
          <h2>Marketing minds</h2>
          <p class="st-sub">${eco.n8n?.authOk ? 'Connected to n8n. Studio holds the book. Plan channels and timing below — minds execute after you approve.' : (eco.n8n?.error || 'n8n is not connected. Paste the API key under Connectors, then Automate.')}</p>
          ${ecoPillsHtml(eco)}
        </div>
        <div class="minds-top-actions">
          <button class="btn primary" id="btnAutomate">${missing ? 'Automate — install the team' : 'Refresh the team'}</button>
          <button class="btn ghost" id="n8nTabEditor">${state.n8nTab === 'runs' ? 'See canvas' : 'Canvas'}</button>
          <button class="btn ghost" id="n8nTabRuns">${state.n8nTab === 'runs' ? 'Runs · on' : 'See runs'}</button>
          <a class="btn ghost" href="${esc(editor)}" target="_blank" rel="noopener">Open this mind</a>
          <a class="btn ghost" href="http://127.0.0.1:5678/" target="_blank" rel="noopener">n8n direct</a>
        </div>
      </header>
      <div class="minds-row">
        ${minds.map((m) => `
          <button type="button" class="mind-card ${m.id && m.id === state.wfId ? 'on' : ''} ${m.installed ? 'in' : 'out'}" data-mind="${esc(m.id || m.key)}" ${m.id ? `data-wf="${esc(m.id)}"` : ''} title="${esc(m.does)}">
            <em>${m.active ? 'Live' : m.installed ? 'Off' : 'Missing'}</em>
            <b>${esc(m.title)}</b>
          </button>`).join('')}
      </div>
      ${plannerPanelHtml(plan)}
      <div class="auto-body">
        <iframe class="auto-frame" title="n8n mind" src="${esc(frame)}" allow="clipboard-read; clipboard-write; fullscreen"></iframe>
        <aside class="minds-rail">
          <div class="st-kicker">This mind</div>
          <h3>${esc(pick?.title || 'Not installed')}</h3>
          <p class="st-note">${esc(pick?.does || '')}</p>
          <p class="st-note"><b>Talks to</b> ${esc(pick?.talks || '—')}<br><b>Thinks</b> ${esc(pick?.thinks || '—')}</p>
          <p class="st-note">${pick?.wired ? 'Webhook wired into Studio.' : 'Webhook not wired yet. Automate does that.'}</p>
          <div class="st-kicker">Where memory lives</div>
          <p class="st-note">Approved and discarded pieces write <code>memory/*</code> in the studio database. n8n reads them through <code>GET /api/ecosystem</code>. Nothing is stored inside n8n.</p>
          ${(eco.memory || []).slice(0, 4).map((m) => `<div class="row"><span>${esc(m.kind)} · ${esc((m.text || '').slice(0, 90))}</span><small>${fmtWhen(m.at)}</small></div>`).join('') || '<p class="empty">Memory is empty until you approve or discard.</p>'}
          <div class="st-kicker">Database</div>
          <p class="st-note"><code>${esc(db.file || 'data/db.json')}</code> on this machine. ${esc(db.where || '')}</p>
          <p class="st-note">Pieces ${db.pieces || 0} · Approvals ${db.approvals || 0} · Queue ${db.schedule || 0} · Memory ${db.memory || 0} · Contacts ${db.contacts || 0} · KB ${db.kb || 0}</p>
          <div class="st-kicker">MCP</div>
          <p class="st-note">${esc(eco.mcp?.note || 'Studio is not an MCP client. n8n minds are webhooks.')}</p>
          ${eco.mcp?.url ? `<p class="st-note"><code>${esc(eco.mcp.url)}</code></p>` : ''}
          <div class="st-kicker">Last thoughts</div>
          ${(eco.thinking || []).slice(0, 6).map((t) => `<div class="row"><span>${esc(t.action)} · ${esc(t.objectId || '')}</span><small>${fmtWhen(t.at)}</small></div>`).join('') || '<p class="empty">No n8n thoughts yet.</p>'}
          <div class="st-kicker">Runs</div>
          ${(ex.executions || []).slice(0, 6).map((e) => `<div class="row"><span>${esc(e.status)}</span><small>${fmtWhen(e.startedAt)}</small></div>`).join('') || '<p class="empty">No runs yet.</p>'}
        </aside>
      </div>
      <div class="auto-bar">
        <textarea id="orch" rows="1" placeholder="Brief for the floor chief — one reel, a week of drains, a TPO morning…"></textarea>
        <button class="btn primary" id="orchGo">Run floor chief</button>
        <button class="btn ghost" id="revGo">Run network reviewer</button>
        <button class="btn ghost" id="gateGo">Run quality gate</button>
      </div>
    </div>`;
  $('main').querySelectorAll('[data-wf]').forEach((b) => b.onclick = () => { state.wfId = b.dataset.wf; state.n8nTab = 'editor'; viewAutomation(); });
  const bAuto = $('btnAutomate');
  if (bAuto) bAuto.onclick = () => runAutomate(bAuto);
  const tabEd = $('n8nTabEditor');
  if (tabEd) tabEd.onclick = () => { state.n8nTab = 'editor'; viewAutomation(); };
  const tabRuns = $('n8nTabRuns');
  if (tabRuns) tabRuns.onclick = () => { state.n8nTab = 'runs'; viewAutomation(); };
  $('orchGo').onclick = async () => {
    const request = $('orch').value.trim();
    if (!request) return toast('Write the brief');
    $('orchGo').disabled = true;
    toast('Floor chief → plan only (no artwork yet)…');
    try {
      const out = await api('/api/n8n/orchestrate', { method: 'POST', body: { request, render: 'none' } });
      const assetId = out.reply?.assetId || out.reply?.body?.assetId || out.assetId;
      if (out.ok === false) toast('n8n returned an error');
      else toast('Plan ready · read the fields in Marketing, then Build');
      if (assetId) {
        state.mktMode = 'plan';
        setRail('d', true);
        goMkt(assetId);
      } else { state.n8nTab = 'runs'; viewAutomation(); }
    } catch (e) { toast(e.message); $('orchGo').disabled = false; }
  };
  $('gateGo').onclick = async () => {
    $('gateGo').disabled = true;
    toast('Auditor · Sight · Director…');
    try {
      const pack = await api('/api/assets?limit=8');
      const assetId = state.assetId || (pack.assets || [])[0]?.id;
      if (!assetId) throw new Error('Open a piece in Marketing first');
      const out = await api('/api/n8n/gate', { method: 'POST', body: { assetId } });
      toast(out.gate?.ok ? `Quality gate ${out.gate.score}/100` : 'Gate blocked — see the piece');
      if (assetId) location.hash = '#/marketing/' + encodeURIComponent(assetId);
    } catch (e) { toast(e.message); $('gateGo').disabled = false; }
  };
  $('revGo').onclick = async () => {
    $('revGo').disabled = true;
    toast('Scoring thumbs, first frames, and live views…');
    try {
      const out = await api('/api/network/review', { method: 'POST', body: { source: 'studio' } });
      toast(out.note || 'Review saved');
      location.hash = '#/reporting';
    } catch (e) { toast(e.message); $('revGo').disabled = false; }
  };

  const plSave = $('plSave');
  if (plSave) plSave.onclick = async () => {
    try {
      const out = await api('/api/automation/planner', { method: 'POST', body: { action: 'save', ...plannerReadPrefs() } });
      toast(out.note || 'Planner saved');
      viewAutomation();
    } catch (e) { toast(e.message); }
  };
  const plPropose = $('plPropose');
  if (plPropose) plPropose.onclick = async () => {
    plPropose.disabled = true;
    toast('Week desk / AI is proposing slots…');
    try {
      const out = await api('/api/automation/planner', { method: 'POST', body: { action: 'propose', ...plannerReadPrefs() } });
      toast(out.note || 'Plan ready');
      viewAutomation();
    } catch (e) { toast(e.message); plPropose.disabled = false; }
  };
  const plApply = $('plApply');
  if (plApply) plApply.onclick = async () => {
    const all = plan?.proposal?.slots || [];
    const picked = [];
    $('main').querySelectorAll('[data-slot]').forEach((el) => {
      if (el.checked && all[Number(el.dataset.slot)]) picked.push(all[Number(el.dataset.slot)]);
    });
    if (!picked.length) return toast('Select at least one slot');
    plApply.disabled = true;
    try {
      const out = await api('/api/automation/planner', { method: 'POST', body: { action: 'apply', slots: picked } });
      toast(out.note || out.applied?.note || 'Slots applied');
      viewAutomation();
    } catch (e) { toast(e.message); plApply.disabled = false; }
  };
  const plOpenQueue = $('plOpenQueue');
  if (plOpenQueue) plOpenQueue.onclick = () => { location.hash = '#/marketing/queue'; };
  const plSaveTimer = $('plSaveTimer');
  if (plSaveTimer) plSaveTimer.onclick = async () => {
    try {
      const out = await api('/api/automation/planner', {
        method: 'POST',
        body: { action: 'timer', intervalMinutes: Number($('plMins')?.value) || 240, startAt: $('plQStart')?.value || '' },
      });
      toast(out.note || 'Timer saved');
      viewAutomation();
    } catch (e) { toast(e.message); }
  };
  const plArm = $('plArm');
  if (plArm) plArm.onclick = async () => {
    const on = !plan?.live?.queueOn;
    if (on && !(plan?.live?.counts?.queued) && !(plan?.live?.counts?.ready)) {
      toast('Add approved pieces or apply a plan first');
      return;
    }
    try {
      const out = await api('/api/automation/planner', {
        method: 'POST',
        body: {
          action: 'timer',
          on,
          intervalMinutes: Number($('plMins')?.value) || 240,
          startAt: $('plQStart')?.value || '',
        },
      });
      toast(out.note || (on ? 'Queue on' : 'Queue paused'));
      viewAutomation();
    } catch (e) { toast(e.message); }
  };
  const plReviewNow = $('plReviewNow');
  if (plReviewNow) plReviewNow.onclick = async () => {
    plReviewNow.disabled = true;
    toast('Reading posted pieces…');
    try {
      await api('/api/network/review', { method: 'POST', body: { source: 'studio' } });
      toast('Posted data refreshed');
      viewAutomation();
    } catch (e) { toast(e.message); plReviewNow.disabled = false; }
  };
  $('main').querySelectorAll('[data-gate], [data-pool]').forEach((b) => {
    b.onclick = () => goMkt(b.dataset.gate || b.dataset.pool);
  });

  autoPoll = setInterval(async () => {
    if (state.view !== 'automation') return stopAutoPoll();
    const a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) return;
    try {
      const liveSnap = await api('/api/automation/planner');
      const box = $('plLive');
      if (!box || !liveSnap?.live) return;
      const L = liveSnap.live;
      const C = L.counts || {};
      const Q = L.channelsQueued || {};
      box.innerHTML = `
        <div class="pl-stat"><span>Queue</span><b class="${L.queueOn ? 'on' : 'off'}">${L.queueOn ? 'On' : 'Off'}</b></div>
        <div class="pl-stat"><span>Ready</span><b>${C.ready || 0}</b></div>
        <div class="pl-stat"><span>In line</span><b>${C.queued || 0}</b></div>
        <div class="pl-stat"><span>Posted</span><b>${C.posted || 0}</b></div>
        <div class="pl-stat"><span>IG / TT / YT</span><b>${Q.instagram || 0} · ${Q.tiktok || 0} · ${Q.youtube || 0}</b></div>
        <div class="pl-stat"><span>Sentiment</span><b>${esc(L.sentiment || 'unavailable')}</b></div>
        <div class="pl-stat"><span>Next</span><b>${L.next ? esc(`${L.next.date || ''} ${L.next.time || ''}`.trim() + ' CT') : '—'}</b></div>
        <div class="pl-stat"><span>OCR</span><b class="${L.ocr?.installed ? 'on' : 'off'}">${L.ocr?.installed ? 'Tesseract on' : 'Brightness only'}</b></div>`;
    } catch { /* keep last strip */ }
  }, 12000);
}

async function viewSites() {
  const web = await api('/api/crm/contacts?smart=web').catch(() => ({ contacts: [] }));
  $('main').innerHTML = `
    <div class="sites">
      <div class="card">
        <h2>Inspection form · /book</h2>
        <p class="muted" style="padding:8px 16px 0">Public, no API key. Creates contact + Inspection Booked + appointment. DNC returns 409 if the phone is already marked.</p>
        <iframe class="form-frame" title="Book inspection" src="/book"></iframe>
        <div class="toolbar" style="padding:12px 16px">
          <a class="btn" href="/book" target="_blank" rel="noopener">Open /book</a>
          <button class="btn" id="copyBook">Copy URL</button>
          <button class="btn" id="copyFormApi">Copy POST /api/v1/inspections</button>
        </div>
      </div>
      <div>
        <div class="card" style="margin-bottom:12px">
          <h2>Website</h2>
          <div class="row"><span>supremeroofingus.com</span><a class="btn" href="https://supremeroofingus.com" target="_blank" rel="noopener">Visit</a></div>
          <p class="muted" style="padding:12px 16px">There is no funnel builder. The public site already exists; this form is intake.</p>
        </div>
        <div class="card">
          <h2>Submissions</h2>
          ${(web.contacts || []).map((c) => `<div class="row" data-id="${esc(c.id)}"><span>${esc(c.name)}<br><small>${esc(c.address || '')} · ${esc(c.phone)}</small></span><small>${esc(c.opportunity?.stage || '')}</small></div>`).join('') || '<p class="empty">Nobody has submitted the form yet (except web demos).</p>'}
        </div>
      </div>
    </div>`;
  $('copyBook').onclick = () => copyText(origin() + '/book');
  $('copyFormApi').onclick = () => copyText(`curl -s ${origin()}/api/v1/inspections -H "Content-Type: application/json" -H "X-API-Key: ${apiKey()}" -d ${JSON.stringify(JSON.stringify({ name: 'Alex Rivera', phone: '8475550199', address: '100 Main', city: 'Palatine', access: 'South dock lockbox' }))}`);
  $('main').querySelectorAll('[data-id]').forEach((el) => el.onclick = () => { location.hash = '#/contacts/' + el.dataset.id; });
}

async function viewReputation() {
  const [ready, tasks] = await Promise.all([
    api('/api/crm/contacts?smart=review'),
    api('/api/crm/tasks'),
  ]);
  const asks = (tasks.tasks || []).filter((t) => /review/i.test(t.title) && t.status !== 'done');
  const google = 'https://www.google.com/search?q=Supreme+Roofing+Palatine+IL+reviews';
  $('main').innerHTML = `
    <div class="card" style="margin-bottom:12px">
      <h2>Google reviews</h2>
      <p class="muted" style="padding:12px 16px">Google Business is not connected. Ratings are not invented. A review-ask is a task, then the real search opens.</p>
      <div class="toolbar" style="padding:0 16px 14px">
        <a class="btn primary" href="${google}" target="_blank" rel="noopener">Open Google search</a>
      </div>
    </div>
    <div class="grid-2">
      <div class="card">
        <h2>Ready to ask</h2>
        ${(ready.contacts || []).map((c) => `<div class="row"><span>${esc(c.name)}<br><small>${esc(c.opportunity?.stage || '')} · ${esc(c.phone)}</small></span><button class="btn" data-ask="${esc(c.id)}" ${c.dnc ? 'disabled' : ''}>Ask</button></div>`).join('') || '<p class="empty">Nobody in inspected / quoted / won yet.</p>'}
      </div>
      <div class="card">
        <h2>Open review tasks</h2>
        ${asks.map((t) => `<div class="row"><span class="go" data-cid="${esc(t.contactId)}">${esc(t.title)}<br><small>${esc(t.contact?.name || t.contactId)}</small></span><button class="btn" data-donetk="${esc(t.id)}">Done</button></div>`).join('') || '<p class="empty">No review tasks.</p>'}
      </div>
    </div>`;
  $('main').querySelectorAll('[data-ask]').forEach((b) => b.onclick = async () => {
    try {
      const out = await api(`/api/crm/contacts/${b.dataset.ask}/review-ask`, { method: 'POST', body: {} });
      toast('Review-ask task created');
      if (out.google) window.open(out.google, '_blank', 'noopener');
      viewReputation();
    } catch (e) { toast(e.message); }
  });
  $('main').querySelectorAll('[data-cid]').forEach((el) => el.onclick = () => { if (el.dataset.cid) location.hash = '#/contacts/' + el.dataset.cid; });
  $('main').querySelectorAll('[data-donetk]').forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    try { await api('/api/crm/tasks/' + b.dataset.donetk + '/complete', { method: 'POST', body: {} }); toast('Review task marked done'); viewReputation(); }
    catch (err) { toast(err.message); }
  });
}

function reviewPanelHtml(rev) {
  if (!rev || !rev.summary) {
    return `<div class="card" style="margin-bottom:12px">
      <h2>Network reviewer</h2>
      <p class="muted" style="padding:12px 16px">Scores thumbnails, how the video opens, and live views when a connector answers. Nothing is invented.</p>
      <div class="toolbar" style="padding:0 16px 14px"><button class="btn primary" id="runRev">Run review</button></div>
    </div>`;
  }
  const s = rev.summary;
  const pieces = rev.pieces || [];
  const lowSet = new Set(rev.ranked?.low || []);
  const issueLabel = { dark_open: 'Dark open', no_thumbnail: 'No thumb', weak_hook: 'Weak hook', no_license: 'No license', too_short: 'Too short', too_long: 'Too long', no_voiceover: 'No voice', flat_open: 'Flat open' };
  const viewsHint = (s.viewsKnown || 0) === 0
    ? `<p class="muted" style="padding:0 16px 8px">Views stay unknown until a YouTube key or insights connector answers. <a href="#/connectors">Connectors</a></p>`
    : '';
  return `<div class="card" style="margin-bottom:12px">
    <h2>Network reviewer</h2>
    <p class="muted" style="padding:12px 16px 0">${esc(rev.note || '')} · ${fmtWhen(rev.at)}</p>
    <div class="stats" style="padding:8px 8px 0">
      <div class="stat"><span>Pieces</span><b>${s.pieces || 0}</b></div>
      <div class="stat"><span>Views known</span><b>${s.viewsKnown || 0}</b></div>
      <div class="stat"><span>Low viewed</span><b>${s.lowViewed || 0}</b></div>
      <div class="stat"><span>Watch risk</span><b>${s.watchRisk || 0}</b></div>
      <div class="stat"><span>Sentiment</span><b>${esc(s.sentiment || 'unavailable')}</b></div>
    </div>
    ${viewsHint}
    <div class="toolbar" style="padding:8px 16px 10px"><button class="btn primary" id="runRev">Run again</button></div>
    <div class="rev-grid">
      ${pieces.map((p) => {
        const low = p.viewsKnown && lowSet.has(p.assetId);
        const can = (p.issues || []).length || low;
        return `<article class="rev-card ${p.watchRisk ? 'risk' : ''} ${low ? 'low' : ''}">
          <div class="rev-frames">
            ${p.thumbUrl ? `<img src="${esc(p.thumbUrl)}" alt="thumb">` : '<i>no thumb</i>'}
            ${p.startUrl ? `<img src="${esc(p.startUrl)}" alt="open">` : ''}
            ${p.beatUrl ? `<img src="${esc(p.beatUrl)}" alt="beat">` : ''}
          </div>
          <b>${esc(p.title)}</b>
          <small>${esc(p.channel)} · craft ${p.score}${p.viewsKnown ? ` · ${p.views} views` : ' · views unknown'}</small>
          <p>${(p.issues || []).map((i) => `<em>${esc(issueLabel[i] || i)}</em>`).join('') || '<em>Clean open</em>'}</p>
          <button type="button" class="btn ${can ? 'primary' : ''}" data-recut="${esc(p.assetId)}" data-low="${low ? '1' : ''}" ${can ? '' : 'disabled'}>${can ? 'Rebuild with these notes' : 'Clean open'}</button>
        </article>`;
      }).join('') || '<p class="empty">Nothing posted yet.</p>'}
    </div>
  </div>`;
}

async function viewReporting() {
  const [d, digest, ex, rev] = await Promise.all([
    api('/api/crm/dashboard'),
    api('/api/n8n/digest').catch(() => null),
    api('/api/n8n/executions').catch(() => ({ executions: [] })),
    api('/api/network/review').catch(() => null),
  ]);
  const max = Math.max(1, ...d.pipeline.map((s) => s.count));
  const failed = digest?.failed || [];
  const review = digest?.awaitingReview || [];
  $('main').innerHTML = `
    ${reviewPanelHtml(rev)}
    <div class="stats">
      <div class="stat"><span>Contacts</span><b>${d.stats.contacts}</b></div>
      <div class="stat"><span>Open pipeline</span><b>${d.stats.opportunities}</b></div>
      <div class="stat"><span>Won (count)</span><b>${d.stats.won}</b></div>
      <div class="stat"><span>Today inspections</span><b>${d.stats.appointmentsToday}</b></div>
    </div>
    <div class="card" style="margin-bottom:12px">
      <h2>Pipeline · commercial roofing</h2>
      <div class="bars">
        ${d.pipeline.map((s) => `<div class="bar"><span>${esc(s.label)}</span><i style="width:${Math.round((s.count / max) * 100)}%"></i><b>${s.count}</b></div>`).join('')}
      </div>
      <p class="muted" style="padding:8px 16px 14px">Real counts. No money forecast: there are no prices in the book.</p>
    </div>
    <div class="grid-2">
      <div class="card">
        <h2>Spine events</h2>
        ${(d.activity || []).map((a) => `<div class="row ${a.contactId ? 'go' : ''}" data-cid="${esc(a.contactId || '')}"><span>${esc(enCopy(a.text))}</span><small>${fmtWhen(a.at)}</small></div>`).join('') || '<p class="empty">No events</p>'}
      </div>
      <div class="card">
        <h2>n8n runs</h2>
        ${(ex.executions || []).slice(0, 10).map((e) => `<div class="row"><span>${esc(e.status)} · ${esc(e.workflow || '')}</span><small>${fmtWhen(e.startedAt)}</small></div>`).join('') || '<p class="empty">No executions</p>'}
        <h2 style="border-top:1px solid var(--line)">Launch digest</h2>
        ${failed.length ? failed.map((f) => `<div class="row"><span>${esc(f.title || f.id)}<br><small>${esc(f.note || f.status)}</small></span><small>${esc(f.time || '')}</small></div>`).join('') : '<p class="empty">No launch failures today</p>'}
        ${review.length ? `<p class="muted" style="padding:8px 16px">${review.length} pieces in review</p>` : ''}
      </div>
    </div>`;
  $('main').querySelectorAll('[data-cid]').forEach((el) => el.onclick = () => { if (el.dataset.cid) location.hash = '#/contacts/' + el.dataset.cid; });
  const runRev = $('runRev');
  if (runRev) runRev.onclick = async () => {
    runRev.disabled = true;
    toast('Scoring thumbs, first frames, and live views…');
    try {
      await api('/api/network/review', { method: 'POST', body: { source: 'studio' } });
      toast('Review saved');
      viewReporting();
    } catch (e) { toast(e.message); runRev.disabled = false; }
  };
  $('main').querySelectorAll('[data-recut]').forEach((b) => {
    b.onclick = async () => {
      const piece = (rev?.pieces || []).find((p) => p.assetId === b.dataset.recut);
      b.disabled = true;
      try {
        await recutPiece(b.dataset.recut, piece?.issues || [], b.dataset.low === '1');
      } catch (e) { toast(e.message); b.disabled = false; }
    };
  });
}

function apiCardHtml(p) {
  const on = p.connected ? 'on' : '';
  const badge = p.connected ? (p.local ? 'Local' : 'Connected') : 'Off';
  return `
    <div class="api-card ${on}" data-api="${esc(p.id)}">
      <div class="api-head"><b>${esc(p.name)}</b><span class="dot ${p.connected ? 'ok' : 'bad'}">${badge}</span></div>
      <p class="muted">${esc(p.note || '')}${p.kind ? ` · ${esc(p.kind)}` : ''}${p.auth && p.custom ? ` · auth ${esc(p.auth)}` : ''}</p>
      ${p.builtIn ? '' : `<input type="password" data-env="${esc(p.envKey || '')}" placeholder="${esc(p.masked || 'Paste key (optional for local)')}" autocomplete="off">`}
      ${p.extraKey ? `<input data-extra="${esc(p.extraKey)}" placeholder="${esc(p.extraMasked || 'Endpoint URL')}" autocomplete="off">` : ''}
      <div class="st-row">
        ${p.builtIn || p.custom ? '' : `<button type="button" class="btn primary" data-connect="${esc(p.id)}">Connect</button>`}
        <button type="button" class="btn" data-test="${esc(p.id)}">Test</button>
        ${p.custom ? `<button type="button" class="btn danger" data-forget="${esc(p.id)}">Remove</button>` : ''}
      </div>
    </div>`;
}

function leadStatusLabel(st) {
  const x = String(st || '').toLowerCase();
  if (x === 'proposed') return 'Ready';
  if (x === 'needs_fill') return 'Needs fill';
  if (x === 'accepted') return 'In CRM';
  if (x === 'skipped') return 'Skipped';
  if (x === 'duplicate') return 'Already in book';
  if (x === 'dnc') return 'Do-not-contact';
  if (x === 'running') return 'Hunting';
  if (x === 'ready') return 'Ready';
  if (x === 'draft') return 'Draft';
  return st || '—';
}

function goLeads(id) {
  const next = id ? '#/leads/' + encodeURIComponent(id) : '#/leads';
  if (location.hash === next) viewLeads();
  else location.hash = next;
}

async function viewLeads() {
  const data = await api('/api/leads');
  const sessions = data.sessions || [];
  let sess = null;
  if (state.id) {
    sess = await api('/api/leads/' + encodeURIComponent(state.id)).catch(() => null);
  } else if (sessions[0]) {
    sess = sessions[0];
  }
  const rows = sess?.candidates || [];
  const huntBusy = sess?.status === 'running';
  $('main').innerHTML = `
    <div class="leads-desk">
      <aside class="leads-list">
        <header>
          <div class="st-kicker">Public research</div>
          <h2>Sessions</h2>
        </header>
        ${sessions.length ? sessions.map((s) => `<button type="button" class="leads-ses ${s.id === sess?.id ? 'on' : ''}" data-sid="${esc(s.id)}">
          <b>${esc(s.brief || 'Lead session').slice(0, 72)}</b>
          <small>${esc(leadStatusLabel(s.status))} · ${esc(s.city || 'IL')} · ${(s.candidates || []).length} names</small>
        </button>`).join('') : '<p class="empty">No sessions yet</p>'}
      </aside>
      <div class="leads-main">
        <div class="leads-brief">
          <div>
            <div class="st-kicker">Lead session</div>
            <h2>Find commercial roofing leads</h2>
            <p class="muted">Research APIs name public companies. Playwright (or fetch) opens the cited page to fill missing phone, email, or address. Nothing is invented. Do-not-contact still wins. LinkedIn, Facebook, and Maps are not opened.</p>
          </div>
          <p class="leads-flags">
            <span class="eco-pill ${data.perplexity ? 'on' : 'off'}">Perplexity</span>
            <span class="eco-pill on">Playwright / fetch</span>
          </p>
        </div>
        <form class="leads-form" id="leadForm">
          <label>City / area
            <input id="leadCity" value="${esc(sess?.city || 'Palatine, IL')}" maxlength="80">
          </label>
          <label>Who to find
            <textarea id="leadBrief" rows="3" placeholder="Property managers of commercial buildings in Palatine and Arlington Heights that need TPO / EPDM work"></textarea>
          </label>
          <label>Public company URLs (optional)
            <textarea id="leadUrls" rows="2" placeholder="https://example-pm.com/contact"></textarea>
          </label>
          <button type="submit" class="btn primary" id="leadHunt" ${huntBusy ? 'disabled' : ''}>${huntBusy ? 'Hunting…' : 'Hunt leads'}</button>
        </form>
        ${sess ? `<div class="leads-note">${esc(sess.note || '')}${sess.used ? `<small> · ${[sess.used.perplexity && 'search API', sess.used.playwright && 'Playwright', sess.used.fetch && 'fetch'].filter(Boolean).join(' · ') || 'no browse yet'}</small>` : ''}</div>
        <div class="leads-table">
          ${rows.length ? rows.map((c) => `<article class="lead-row st-${esc(c.status || '')}">
            <div>
              <b>${esc(c.company || '(open the source page)')}</b>
              <small>${esc([c.title, c.firstName, c.lastName].filter(Boolean).join(' · ') || c.role || 'property manager')}</small>
              ${c.sourceUrl ? `<a href="${esc(c.sourceUrl)}" target="_blank" rel="noopener">${esc(c.sourceTitle || c.sourceUrl)}</a>` : '<small>No citation</small>'}
              ${c.evidence ? `<p>${esc(c.evidence)}</p>` : ''}
              ${c.reason ? `<p class="lead-reason">${esc(c.reason)}</p>` : ''}
            </div>
            <div>
              <span>${esc(c.phone || '—')}</span>
              <small>${esc(c.email || '')}</small>
              <small>${esc([c.address, c.city, c.state].filter(Boolean).join(', '))}</small>
            </div>
            <div class="lead-miss">${(c.missing || []).length ? (c.missing || []).map((m) => `<i>${esc(m)}</i>`).join('') : ''}<em>${esc(leadStatusLabel(c.status))}</em></div>
            <div class="lead-acts">
              ${c.status === 'accepted' ? `<a class="btn" href="#/contacts/${esc(c.contactId)}">Open contact</a>` : ''}
              ${c.status === 'duplicate' && c.matchId ? `<a class="btn" href="#/contacts/${esc(c.matchId)}">Already in book</a>` : ''}
              ${c.status === 'dnc' ? '<span class="badge-dnc">DNC</span>' : ''}
              ${['proposed', 'needs_fill'].includes(c.status) ? `<button type="button" class="btn" data-fill="${esc(c.id)}">Fill from page</button>` : ''}
              ${c.status === 'proposed' ? `<button type="button" class="btn primary" data-accept="${esc(c.id)}">Accept into CRM</button>` : ''}
              ${['proposed', 'needs_fill'].includes(c.status) ? `<button type="button" class="btn" data-skip="${esc(c.id)}">Skip</button>` : ''}
            </div>
          </article>`).join('') : '<p class="empty">Hunt to list public companies. Accept only names you will call.</p>'}
        </div>` : '<p class="empty">Write a brief and hunt. Results stay in the book until you Accept.</p>'}
      </div>
    </div>`;
  $('main').querySelectorAll('[data-sid]').forEach((b) => { b.onclick = () => goLeads(b.dataset.sid); });
  const form = $('leadForm');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('leadHunt');
    btn.disabled = true;
    btn.textContent = 'Hunting…';
    toast('Hunting public leads. Playwright opens cited pages for missing fields.');
    try {
      const urls = $('leadUrls').value.split(/\s+/).filter(Boolean);
      const out = await api('/api/leads', {
        method: 'POST',
        body: { brief: $('leadBrief').value.trim(), city: $('leadCity').value.trim(), urls, run: true },
      });
      toast(out.note || 'Session ready');
      goLeads(out.id);
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
      btn.textContent = 'Hunt leads';
    }
  };
  const sid = sess?.id;
  $('main').querySelectorAll('[data-fill]').forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      toast('Opening the public page…');
      try {
        const out = await api(`/api/leads/${encodeURIComponent(sid)}/candidates/${encodeURIComponent(b.dataset.fill)}/fill`, { method: 'POST', body: {} });
        toast(out.browse?.ok ? `Filled via ${out.via || 'page'}` : (out.browse?.error || 'No extra fields on that page'));
        goLeads(sid);
      } catch (err) { toast(err.message); b.disabled = false; }
    };
  });
  $('main').querySelectorAll('[data-accept]').forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try {
        const out = await api(`/api/leads/${encodeURIComponent(sid)}/candidates/${encodeURIComponent(b.dataset.accept)}/accept`, { method: 'POST', body: {} });
        toast(out.already ? 'Already in the book' : 'Contact is on the spine as New Lead');
        if (out.contactId) location.hash = '#/contacts/' + out.contactId;
        else goLeads(sid);
      } catch (err) { toast(err.message); b.disabled = false; }
    };
  });
  $('main').querySelectorAll('[data-skip]').forEach((b) => {
    b.onclick = async () => {
      try {
        await api(`/api/leads/${encodeURIComponent(sid)}/candidates/${encodeURIComponent(b.dataset.skip)}/skip`, { method: 'POST', body: {} });
        goLeads(sid);
      } catch (err) { toast(err.message); }
    };
  });
}

async function viewConnectors() {
  const [boot, n8n, catalog, cfg] = await Promise.all([
    api('/api/crm/bootstrap'),
    api('/api/n8n/status').catch(() => ({})),
    api('/api').catch(() => ({})),
    api('/api/config').catch(() => ({ providers: [] })),
  ]);
  window.__boot = boot;
  const key = boot.apiKey || '';
  const groups = [
    ['ai', 'AI copy'],
    ['media', 'Image & video'],
    ['launch', 'Publish & n8n'],
    ['insights', 'Network insights'],
    ['custom', 'Custom & local'],
  ];
  const byGroup = (g) => (cfg.providers || []).filter((p) => p.group === g);
  $('main').innerHTML = `
    <div class="grid-2">
      <div class="facts">
        <h3>Business profile</h3>
        <div><dt>Name</dt><dd>${esc(boot.location.legal)}</dd></div>
        <div><dt>Phone</dt><dd>${esc(boot.location.phone)}</dd></div>
        <div><dt>Address</dt><dd>${esc(boot.location.address)}</dd></div>
        <div><dt>License</dt><dd>${esc(boot.location.license)}</dd></div>
        <div><dt>Timezone</dt><dd>${esc(boot.location.timezone)}</dd></div>
        <div><dt>Publish</dt><dd>Instagram, TikTok, YouTube</dd></div>
      </div>
      <div class="facts">
        <h3>Status</h3>
        <div><dt>n8n</dt><dd>${n8n.reachable && n8n.authOk ? 'Connected' : 'Down'}</dd></div>
        <div><dt>Twilio SMS</dt><dd>Not connected — messages log only</dd></div>
        <div><dt>Gmail send</dt><dd>Not connected — messages log only</dd></div>
        <div><dt>Stripe</dt><dd>Not connected</dd></div>
        <div><dt>Google Business</dt><dd>Not connected</dd></div>
        <p class="muted" style="margin-top:12px">DNC overrides every list, tag and storm queue. Ambiguous suppression fails closed.</p>
      </div>
    </div>
    <div class="card" style="margin-top:14px">
      <h2>Connectors</h2>
      <p class="muted" style="padding:12px 16px 0">Built-in engines, n8n, and any custom or local HTTP API. Keys stay on this machine. A local connector can run with no key.</p>
      <div class="row"><span>Default copy engine</span>
        <select id="defProv">${['deepseek','openai','xai','anthropic'].concat((cfg.providers||[]).filter((p)=>p.custom && p.kind==='openai_compatible').map((p)=>p.id)).map((id) => `<option value="${esc(id)}" ${cfg.defaultTextProvider===id?'selected':''}>${esc(id)}</option>`).join('')}</select>
      </div>
      ${groups.map(([g, label]) => `
        <h3 class="api-group">${esc(label)}</h3>
        <div class="api-grid">${byGroup(g).map(apiCardHtml).join('') || (g === 'custom' ? '<p class="empty">None yet. Add a local or remote connector below.</p>' : g === 'insights' ? '<p class="empty">Optional. YouTube or Instagram keys, or a custom insights JSON.</p>' : '')}</div>
      `).join('')}
      <h3 class="api-group">Add a connector</h3>
      <div class="api-add">
        <input id="cName" placeholder="Name — e.g. Local Ollama">
        <select id="cKind">
          <option value="openai_compatible">OpenAI-compatible chat (local or cloud)</option>
          <option value="http">HTTP API (local or cloud)</option>
          <option value="insights">Insights JSON (views / comments)</option>
          <option value="image">Image endpoint</option>
          <option value="webhook">Webhook</option>
        </select>
        <input id="cUrl" placeholder="http://127.0.0.1:11434/v1  or  https://api.example.com">
        <select id="cAuth">
          <option value="none">Auth: none (local OK)</option>
          <option value="bearer">Auth: Bearer token</option>
          <option value="header">Auth: custom header</option>
        </select>
        <input id="cKey" placeholder="Key (leave empty if auth is none)" type="password" autocomplete="off">
        <input id="cHeader" placeholder="Header name if custom (X-API-Key)">
        <input id="cModel" placeholder="Model id (optional)">
        <button type="button" class="btn primary" id="cAdd">Add connector</button>
      </div>
    </div>
    <div class="card" style="margin-top:14px">
      <h2>Studio Open API · paste into another app</h2>
      <p class="muted" style="padding:12px 16px 0">Header <code>X-API-Key</code> or <code>Authorization: Bearer</code>. CORS open. Catalog at <code>GET /api</code>.</p>
      <div class="row"><span>API key</span><span><code id="apiKeyShow">${esc(maskKey(key))}</code> <button class="btn" id="copyKey">Copy</button></span></div>
      <pre class="st-api">${esc(curlProduce('commercial TPO Palatine plaza', 'instagram', 'png'))}</pre>
      <pre class="st-api">${esc(`curl -s ${origin()}/api/v1/inspections -H "Content-Type: application/json" -H "X-API-Key: ${maskKey(key)}" -d '{"name":"Alex Rivera","phone":"8475550199","address":"100 Main","city":"Palatine"}'`)}</pre>
      <div class="toolbar" style="padding:0 16px 14px">
        <button class="btn" id="copyCat">Copy catalog JSON</button>
        <a class="btn" href="/api" target="_blank" rel="noopener">GET /api</a>
      </div>
    </div>`;
  $('copyKey').onclick = () => copyText(key);
  $('copyCat').onclick = () => copyText(JSON.stringify(catalog, null, 2));
  $('defProv').onchange = async () => {
    try {
      await api('/api/config', { method: 'POST', body: { DEFAULT_TEXT_PROVIDER: $('defProv').value } });
      toast('Default copy engine saved');
    } catch (e) { toast(e.message); }
  };
  $('main').querySelectorAll('[data-connect]').forEach((b) => b.onclick = async () => {
    const card = b.closest('.api-card');
    const p = (cfg.providers || []).find((x) => x.id === b.dataset.connect);
    if (!p) return;
    if (p.custom) return;
    const body = {};
    const keyEl = card.querySelector('[data-env]');
    const extraEl = card.querySelector('[data-extra]');
    if (keyEl?.dataset.env && keyEl.value.trim()) body[keyEl.dataset.env] = keyEl.value.trim();
    if (extraEl?.dataset.extra && extraEl.value.trim()) body[extraEl.dataset.extra] = extraEl.value.trim();
    if (!Object.keys(body).length) return toast('Paste a key (or URL) first');
    b.disabled = true;
    try {
      await api('/api/config', { method: 'POST', body });
      const ping = await api('/api/config/test', { method: 'POST', body: { provider: p.id } }).catch((e) => ({ ok: false, error: e.message }));
      toast(ping.ok ? (ping.detail || 'Connected') : (ping.error || 'Saved, test failed'));
      viewConnectors();
    } catch (e) { toast(e.message); b.disabled = false; }
  });
  $('main').querySelectorAll('[data-test]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try {
      const out = await api('/api/config/test', { method: 'POST', body: { provider: b.dataset.test } });
      toast(out.detail || 'OK');
    } catch (e) { toast(e.message); }
    b.disabled = false;
  });
  $('main').querySelectorAll('[data-forget]').forEach((b) => b.onclick = async () => {
    try {
      await api('/api/config/custom/' + encodeURIComponent(b.dataset.forget), { method: 'DELETE' });
      toast('Connector removed');
      viewConnectors();
    } catch (e) { toast(e.message); }
  });
  $('cAdd').onclick = async () => {
    const name = $('cName').value.trim();
    const url = $('cUrl').value.trim();
    const auth = $('cAuth').value;
    const ckey = $('cKey').value.trim();
    if (!name || !url) return toast('Name and URL are required');
    if (auth !== 'none' && !ckey) return toast('Paste a key, or set auth to none for a local API');
    $('cAdd').disabled = true;
    try {
      const saved = await api('/api/config/custom', {
        method: 'POST',
        body: {
          name, url, key: ckey, auth, kind: $('cKind').value,
          headerName: $('cHeader').value.trim(),
          model: $('cModel').value.trim(),
        },
      });
      const ping = await api('/api/config/test', { method: 'POST', body: { provider: saved.api.id } }).catch((e) => ({ ok: false, error: e.message }));
      toast(ping.ok ? `${name} connected` : (ping.error || 'Saved, test failed'));
      viewConnectors();
    } catch (e) { toast(e.message); $('cAdd').disabled = false; }
  };
}

function paintN8n(s) {
  const el = $('n8nDot');
  const ok = !!(s && s.reachable && s.authOk);
  el.textContent = ok ? 'n8n live' : 'n8n';
  el.className = 'dot ' + (ok ? 'ok' : 'bad');
}

function addMenu() {
  openModal(`
    <h2>Add</h2>
    <div class="outcomes">
      <button class="btn" id="a1">Contact</button>
      <button class="btn" id="a4">Lead session</button>
      <button class="btn" id="a2">Inspection</button>
      <button class="btn" id="a3">Opportunity stays on the contact</button>
    </div>`);
  $('a1').onclick = () => { closeModal(); addContactModal(); };
  $('a4').onclick = () => { closeModal(); location.hash = '#/leads'; };
  $('a2').onclick = () => { closeModal(); bookApptModal(); };
  $('a3').onclick = () => { closeModal(); location.hash = '#/contacts'; };
}

async function boot() {
  navHtml();
  window.__boot = await api('/api/crm/bootstrap');
  api('/api/n8n/status').then(paintN8n).catch(() => paintN8n({}));
  $('btnAdd').onclick = addMenu;
  $('btnLaunch').onclick = () => { location.hash = '#/dashboard'; };
  $('omni').addEventListener('input', async () => {
    const q = $('omni').value.trim();
    const box = $('omniResults');
    if (q.length < 2) { box.hidden = true; return; }
    const res = await api('/api/crm/search?q=' + encodeURIComponent(q));
    box.hidden = false;
    box.innerHTML = (res.contacts || []).map((c) => `<button type="button" data-id="${esc(c.id)}">${esc(c.name)}<br><small>${esc(c.phone || c.city || '')}</small></button>`).join('') || '<p class="empty">No matches</p>';
    box.querySelectorAll('button').forEach((b) => b.onclick = () => { box.hidden = true; location.hash = '#/contacts/' + b.dataset.id; });
  });
  window.addEventListener('hashchange', route);
  route();
}

boot().catch((e) => { $('main').innerHTML = `<p class="empty">${esc(e.message)}</p>`; });
