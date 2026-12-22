import config, { loc } from '../../config.js';
import { t } from './i18n.js';
import { catOf, pad, PRIORITIES } from './ui.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function md(text, msg) {
  let o = esc(text);
  o = o.replace(/```(?:\w+\n)?([\s\S]*?)```/g, '<pre>$1</pre>');
  o = o.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  o = o.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  o = o.replace(/(^|\W)\*([^*\n]+)\*(?=\W|$)/g, '$1<i>$2</i>');
  o = o.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
  o = o.replace(/^(?:&gt;|>) ?(.+)$/gm, '<blockquote>$1</blockquote>');
  o = o.replace(/&lt;@!?(\d+)&gt;/g, (_, id) => `<span class="mention">@${esc(msg?.mentions?.users?.get(id)?.username ?? 'user')}</span>`);
  o = o.replace(/&lt;#(\d+)&gt;/g, '<span class="mention">#channel</span>');
  o = o.replace(/&lt;@&amp;(\d+)&gt;/g, '<span class="mention">@role</span>');
  o = o.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" rel="noopener noreferrer">$1</a>');
  return o.replace(/<\/blockquote>\n/g, '</blockquote>').replace(/\n/g, '<br>');
}

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/></svg>';

function body(m) {
  const atts = [...m.attachments.values()].map((x) =>
    (x.contentType ?? '').startsWith('image/')
      ? `<a href="${esc(x.url)}" rel="noopener noreferrer"><img class="img" src="${esc(x.url)}" alt="${esc(x.name)}" loading="lazy"></a>`
      : `<a class="file" href="${esc(x.url)}" rel="noopener noreferrer">${esc(x.name)}</a>`).join('');
  const embeds = m.embeds.map((e) => `<div class="emb" style="border-color:${e.hexColor ?? '#F5B83D'}">
    ${e.author?.name ? `<div class="ea">${esc(e.author.name)}</div>` : ''}${e.title ? `<div class="et">${esc(e.title)}</div>` : ''}
    ${e.description ? `<div class="ed" dir="auto">${md(e.description, m)}</div>` : ''}
    ${(e.fields ?? []).map((f) => `<div class="ef"><b>${esc(f.name)}</b><div dir="auto">${md(f.value, m)}</div></div>`).join('')}</div>`).join('');
  return `${m.content ? `<div class="c" dir="auto">${md(m.content, m)}</div>` : ''}${atts}${embeds}`;
}

export async function buildTranscript(channel, ticket) {
  const all = [];
  let before;
  while (all.length < config.transcriptMaxMessages) {
    const batch = await channel.messages.fetch({ limit: 100, before }).catch(() => null);
    if (!batch?.size) break;
    all.push(...batch.values());
    before = batch.last().id;
  }
  all.reverse();

  const people = new Map();
  for (const m of all) {
    const p = people.get(m.author.id) ?? { a: m.author, n: 0 };
    p.n += 1; people.set(m.author.id, p);
  }
  const role = (a) => (a.id === ticket.userId ? ['owner', 'OWNER'] : a.bot ? ['bot', 'BOT'] : ['staff', 'STAFF']);

  let html = '', lastDay = '', lastAuthor = '', lastTime = 0;
  for (const m of all) {
    const d = new Date(m.createdTimestamp);
    const day = d.toISOString().slice(0, 10);
    if (day !== lastDay) {
      html += `<div class="day"><span>${d.toUTCString().slice(0, 16)}</span></div>`;
      lastDay = day; lastAuthor = '';
    }
    const grouped = lastAuthor === m.author.id && m.createdTimestamp - lastTime < 7 * 60e3;
    lastAuthor = m.author.id; lastTime = m.createdTimestamp;
    const time = d.toISOString().slice(11, 16);
    const [rc, rl] = role(m.author);
    html += grouped
      ? `<div class="msg grp"><div class="gt">${time}</div><div class="bd">${body(m)}</div></div>`
      : `<div class="msg"><img class="av" src="${esc(m.author.displayAvatarURL({ extension: 'png', size: 64 }))}" alt="" loading="lazy">
         <div class="bd"><div class="meta"><span class="nm">${esc(m.author.globalName ?? m.author.username)}</span><span class="tag ${rc}">${rl}</span><time>${time} UTC</time></div>${body(m)}</div></div>`;
  }

  const cat = catOf(ticket);
  const prio = PRIORITIES[ticket.priority] ?? PRIORITIES.normal;
  const end = ticket.closedAt ?? Date.now();
  const mins = Math.max(1, Math.round((end - ticket.createdAt) / 60000));
  const dur = mins >= 1440 ? `${Math.floor(mins / 1440)}d ${Math.floor((mins % 1440) / 60)}h` : mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
  const owner = people.get(ticket.userId)?.a;
  const stat = (k, v) => `<div class="stat"><span>${esc(k)}</span><b>${v}</b></div>`;

  const page = `<!doctype html><html lang="${config.language}" dir="${config.language === 'fa' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light">
<title>${esc(pad(ticket.number))} — ${esc(ticket.subject)} · ${esc(config.brand.name)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Vazirmatn:wght@400;500;700&display=swap">
<style>
:root{--bg:#05060f;--card:#0e1223;--card2:#131833;--bd:#222a4a;--fg:#e8ecf8;--mut:#94a3b8;--a:#F5B83D;--b:#C98A1B;--ok:#34d399}
@media (prefers-color-scheme:light){:root{--bg:#f6f7fb;--card:#fff;--card2:#f0f2fa;--bd:#dfe3f0;--fg:#0f172a;--mut:#475569}}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.6 Inter,Vazirmatn,'Segoe UI',Tahoma,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
body:before{content:"";position:fixed;inset:0;z-index:-1;background:radial-gradient(700px 380px at 0% 0%,rgba(247,201,72,.28),transparent 70%),radial-gradient(640px 360px at 100% 0%,rgba(201,138,27,.16),transparent 70%)}
.wrap{max-width:920px;margin:0 auto;padding:28px 16px 80px}
.hero{display:flex;gap:18px;align-items:center;padding:26px;border:1px solid var(--bd);border-radius:22px;background:linear-gradient(150deg,var(--card2),var(--card));box-shadow:0 20px 60px rgba(0,0,0,.25)}
.logo{flex:none;width:58px;height:58px;border-radius:16px;display:grid;place-items:center;color:#1a1203;background:linear-gradient(135deg,#FFE9A0,var(--b))}.logo svg{width:30px;height:30px}
.hero h1{margin:0;font-size:26px;line-height:1.2;letter-spacing:-.02em}.hero p{margin:4px 0 0;color:var(--mut)}
.chip{display:inline-block;margin-top:10px;padding:3px 11px;border-radius:999px;font-size:12px;font-weight:700;background:rgba(247,201,72,.16);color:#FFE9A0;border:1px solid rgba(247,201,72,.4)}
@media (prefers-color-scheme:light){.chip{color:#8a5a0b}}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;margin:14px 0}
.stat{padding:14px 16px;border:1px solid var(--bd);border-radius:16px;background:var(--card)}.stat span{display:block;font-size:12px;color:var(--mut);font-weight:600;text-transform:uppercase;letter-spacing:.06em}.stat b{font-size:18px}
.bar{position:sticky;top:0;z-index:5;display:flex;gap:10px;align-items:center;padding:10px 0;margin-bottom:6px;background:linear-gradient(var(--bg) 70%,transparent)}
.bar input{flex:1;min-height:44px;padding:0 16px;border-radius:12px;border:1px solid var(--bd);background:var(--card);color:var(--fg);font:inherit}
.bar input:focus-visible{outline:2px solid var(--a);outline-offset:2px}
.cnt{color:var(--mut);font-size:13px;white-space:nowrap}
.ppl{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}.pp{display:flex;gap:8px;align-items:center;padding:5px 12px 5px 5px;border:1px solid var(--bd);border-radius:999px;background:var(--card);font-size:13px}.pp img{width:24px;height:24px;border-radius:50%}.pp i{font-style:normal;color:var(--mut)}
.day{display:flex;align-items:center;gap:12px;margin:22px 0 8px;color:var(--mut);font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}.day:before,.day:after{content:"";flex:1;height:1px;background:var(--bd)}
.msg{display:flex;gap:14px;padding:8px 12px;border-radius:14px;transition:background .15s}.msg:hover{background:var(--card)}.msg.grp{padding-top:0;padding-bottom:2px}
.av{width:42px;height:42px;border-radius:50%;flex:none;background:var(--card2)}.gt{width:42px;flex:none;text-align:center;font-size:11px;color:transparent}.msg.grp:hover .gt{color:var(--mut)}
.bd{min-width:0;flex:1}.meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.nm{font-weight:700}time{color:var(--mut);font-size:12px}
.tag{font-size:10px;font-weight:800;letter-spacing:.06em;padding:2px 7px;border-radius:6px}.tag.owner{background:rgba(56,189,248,.16);color:#7dd3fc}.tag.staff{background:rgba(247,201,72,.2);color:#FFE9A0}.tag.bot{background:rgba(148,163,184,.2);color:var(--mut)}
@media (prefers-color-scheme:light){.tag.owner{color:#0369a1}.tag.staff{color:#8a5a0b}.mention{color:#8a5a0b;background:rgba(247,201,72,.14)}a{color:#0369a1}}
.c{overflow-wrap:anywhere}code{background:var(--card2);padding:1px 6px;border-radius:6px;font:13px ui-monospace,Consolas,monospace}
pre{background:var(--card2);border:1px solid var(--bd);padding:12px;border-radius:12px;overflow:auto;direction:ltr;text-align:left}blockquote{margin:2px 0;padding:0 12px;border-inline-start:3px solid var(--bd);color:var(--mut)}
a{color:#38bdf8}.mention{background:rgba(247,201,72,.22);color:#FFE9A0;padding:0 5px;border-radius:5px}
.img{max-width:min(380px,100%);max-height:320px;border-radius:12px;margin-top:6px;display:block;border:1px solid var(--bd)}.file{display:inline-block;margin-top:6px;padding:6px 12px;border:1px solid var(--bd);border-radius:10px;background:var(--card)}
.emb{margin-top:6px;max-width:520px;padding:10px 14px;border-radius:10px;background:var(--card);border:1px solid var(--bd);border-inline-start:4px solid var(--a)}.et{font-weight:700}.ea{font-size:12px;color:var(--mut)}.ef{margin-top:8px;font-size:14px}
footer{text-align:center;color:var(--mut);font-size:13px;padding-top:34px}
.hide{display:none}
@media print{body:before{display:none}.bar{display:none}body{background:#fff;color:#000}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
</style></head><body><div class="wrap">
<header class="hero"><div class="logo">${ICON}</div><div><h1>${esc(t('ticket.title', { n: pad(ticket.number) }))} — ${esc(ticket.subject)}</h1>
<p>#${esc(channel.name)}</p><span class="chip">${esc(loc(cat.label))}</span></div></header>
<section class="stats" aria-label="Summary">
${stat(t('f.owner'), esc(owner?.globalName ?? owner?.username ?? ticket.userId))}${stat(t('f.priority'), `${prio.emoji} ${esc(t(`prio.${ticket.priority}`))}`)}
${stat(t('log.duration'), dur)}${stat(t('log.messages'), String(all.length))}</section>
<div class="ppl">${[...people.values()].map(({ a, n }) => `<span class="pp"><img src="${esc(a.displayAvatarURL({ extension: 'png', size: 32 }))}" alt=""> ${esc(a.globalName ?? a.username)} <i>${n}</i></span>`).join('')}</div>
<div class="bar"><input id="q" type="search" placeholder="Search messages…" aria-label="Search messages"><span class="cnt" id="cnt" aria-live="polite"></span></div>
<main id="log">${html || '<p class="cnt">—</p>'}</main>
<footer>${esc(config.brand.footer)}</footer></div>
<script>
const q=document.getElementById('q'),cnt=document.getElementById('cnt'),ms=[...document.querySelectorAll('.msg')];
q.addEventListener('input',()=>{const v=q.value.trim().toLowerCase();let n=0;ms.forEach(m=>{const ok=!v||m.textContent.toLowerCase().includes(v);m.classList.toggle('hide',!ok);if(ok)n++});cnt.textContent=v?n+' / '+ms.length:''});
</script></body></html>`;

  return { buffer: Buffer.from(page, 'utf8'), count: all.length };
}
