// Inspection photo report — real roof photos + IL license. Never invents damage, leaks, or dollars.

export const AREAS = ['drain', 'hvac_curb', 'seam', 'flashing', 'parapet', 'membrane', 'other'];

export const AREA_LABEL = {
  drain: 'Drain',
  hvac_curb: 'HVAC curb',
  seam: 'Seam',
  flashing: 'Flashing',
  parapet: 'Parapet',
  membrane: 'Membrane',
  other: 'Other',
};

export const DISCLAIMER = 'Condition as photographed. Captions are operator text. No damage, leak, or dollar amount is invented.';

export function chicagoStamp(isoStr) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
    }).format(isoStr ? new Date(isoStr) : new Date());
  } catch {
    return String(isoStr || '').slice(0, 10);
  }
}

export function normalizePhoto(raw = {}) {
  const fileId = String(raw.fileId || raw.id || '').replace(/^\/_blob\//, '').trim();
  const area = AREAS.includes(raw.area) ? raw.area : '';
  return {
    fileId,
    caption: String(raw.caption || '').trim().slice(0, 180),
    area,
  };
}

export function normalizeReport(raw = {}, contact = {}) {
  const photos = (Array.isArray(raw.photos) ? raw.photos : []).map(normalizePhoto).filter((p) => /^FILE_[A-Z0-9]+$/.test(p.fileId));
  const address = [contact.address, contact.city, contact.state].filter(Boolean).join(', ');
  return {
    id: raw.id || '',
    contactId: contact.id || raw.contactId || '',
    opportunityId: raw.opportunityId || '',
    appointmentId: raw.appointmentId || '',
    taskId: raw.taskId || '',
    status: ['draft', 'composed', 'sent'].includes(raw.status) ? raw.status : 'draft',
    photos: photos.slice(0, 8),
    note: String(raw.note || '').trim().slice(0, 800),
    pages: Array.isArray(raw.pages) ? raw.pages : [],
    propertyAddress: String(raw.propertyAddress || address || '').slice(0, 200),
    company: String(raw.company || contact.company || '').slice(0, 120),
    license: 'IL #104.018326',
    phone: '(847) 787-7363',
    createdAt: raw.createdAt || '',
    composedAt: raw.composedAt || '',
    sentAt: raw.sentAt || '',
  };
}

export function assertHasPhotos(report) {
  if (!report?.photos?.length) {
    throw Object.assign(new Error('Add at least one inspection photo. Do not invent a roof.'), { status: 400 });
  }
}

export function assertComposed(report) {
  if (!report?.pages?.length) {
    throw Object.assign(new Error('Compose the report from the photos first. Nothing is emailed.'), { status: 400 });
  }
}

export function coverFacts(report, contact = {}, when) {
  const who = [contact.firstName, contact.lastName].filter(Boolean).join(' ') || contact.company || 'Property';
  return {
    kicker: 'Inspection photo report',
    title: report.company || who,
    property: report.propertyAddress || 'Address on the contact',
    date: chicagoStamp(when),
    count: `${report.photos.length} ${report.photos.length === 1 ? 'photograph' : 'photographs'}`,
    note: report.note || '',
    disclaimer: DISCLAIMER,
  };
}

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function buildCoverHtml({ W, H, facts, logoDataUri = '' }) {
  return `<!doctype html>
<html><head><meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${W}px; height: ${H}px; overflow: hidden; background: #0b0f17; font-family: 'Segoe UI', Inter, sans-serif; color: #f8fafc; }
  .page { position: relative; width: ${W}px; height: ${H}px; padding: 64px; display: flex; flex-direction: column; justify-content: space-between;
    background: radial-gradient(900px 500px at 90% 0%, rgba(196,38,22,.28), transparent 55%), linear-gradient(165deg, #121826, #080b11 60%); }
  .hair { position: absolute; inset: 22px; border: 1px solid rgba(255,255,255,.12); border-radius: 16px; pointer-events: none; }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
  .brand { display: flex; align-items: center; gap: 14px; background: rgba(9,12,18,.7); border: 1px solid rgba(255,255,255,.14); padding: 10px 18px 10px 10px; border-radius: 14px; }
  .brand img { height: 36px; background: #fff; border-radius: 8px; padding: 4px 8px; }
  .brand b { display: block; letter-spacing: .12em; text-transform: uppercase; font-size: 16px; }
  .brand span { display: block; color: #94a3b8; font-size: 12px; margin-top: 3px; }
  .lic { font-family: Consolas, monospace; font-size: 13px; letter-spacing: .08em; border: 1px solid rgba(255,255,255,.16); padding: 10px 16px; border-radius: 999px; }
  .mid h1 { font-size: 54px; letter-spacing: -.03em; line-height: 1.05; margin: 10px 0 18px; }
  .kicker { font-family: Consolas, monospace; letter-spacing: .16em; text-transform: uppercase; color: #f1f5f9; font-size: 13px; }
  .kicker::before { content: ''; display: inline-block; width: 28px; height: 2px; background: #e04434; margin-right: 10px; vertical-align: middle; }
  .mid p { color: #cbd5e1; font-size: 22px; line-height: 1.4; max-width: 90%; }
  .note { margin-top: 22px; color: #e2e8f0; font-size: 18px; line-height: 1.45; max-width: 88%; }
  .foot { border-top: 1px solid rgba(255,255,255,.14); padding-top: 18px; display: flex; justify-content: space-between; gap: 16px; font-size: 15px; color: #94a3b8; }
  .foot b { color: #f8fafc; }
</style></head>
<body>
  <div class="page">
    <div class="hair"></div>
    <div class="top">
      <div class="brand">${logoDataUri ? `<img src="${logoDataUri}" alt="SR">` : ''}
        <div><b>Supreme Roofing</b><span>Commercial &amp; industrial · Palatine, IL</span></div>
      </div>
      <div class="lic">IL Lic. #104.018326</div>
    </div>
    <div class="mid">
      <div class="kicker">${esc(facts.kicker)}</div>
      <h1>${esc(facts.title)}</h1>
      <p>${esc(facts.property)}<br>${esc(facts.date)} · ${esc(facts.count)}</p>
      ${facts.note ? `<p class="note">${esc(facts.note)}</p>` : ''}
    </div>
    <div class="foot">
      <span><b>Not a quote.</b> ${esc(facts.disclaimer)}</span>
      <span>(847) 787-7363</span>
    </div>
  </div>
</body></html>`;
}

export function buildPhotoHtml({ W, H, photoDataUri, caption, area, pageLabel, logoDataUri = '' }) {
  const cap = caption || 'No caption — condition as photographed.';
  const areaLine = AREA_LABEL[area] || '';
  return `<!doctype html>
<html><head><meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${W}px; height: ${H}px; overflow: hidden; background: #080a0f; font-family: 'Segoe UI', Inter, sans-serif; color: #f8fafc; }
  .page { position: relative; width: ${W}px; height: ${H}px; }
  .photo { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .scrim { position: absolute; left: 0; right: 0; bottom: 0; height: 38%;
    background: linear-gradient(180deg, transparent, rgba(8,10,15,.92) 70%); }
  .bar { position: absolute; left: 48px; right: 48px; bottom: 40px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
  .bar h2 { font-size: 28px; letter-spacing: -.02em; max-width: 70%; line-height: 1.2; }
  .bar small { display: block; color: #94a3b8; font-size: 14px; margin-top: 8px; letter-spacing: .08em; text-transform: uppercase; }
  .meta { text-align: right; font-size: 14px; color: #cbd5e1; }
  .lic { font-family: Consolas, monospace; font-size: 12px; letter-spacing: .08em; }
  .logo { position: absolute; top: 28px; left: 36px; height: 34px; background: #fff; border-radius: 8px; padding: 4px 8px; }
</style></head>
<body>
  <div class="page">
    ${photoDataUri ? `<img class="photo" src="${photoDataUri}" alt="">` : ''}
    <div class="scrim"></div>
    ${logoDataUri ? `<img class="logo" src="${logoDataUri}" alt="SR">` : ''}
    <div class="bar">
      <div>
        <h2>${esc(cap)}</h2>
        ${areaLine ? `<small>${esc(areaLine)}</small>` : ''}
      </div>
      <div class="meta">
        <div class="lic">IL #104.018326</div>
        <div>${esc(pageLabel)}</div>
      </div>
    </div>
  </div>
</body></html>`;
}
