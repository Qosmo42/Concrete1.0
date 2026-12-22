// Supreme Roofing CRM — location OS (GoHighLevel-shaped, roofing rules underneath).
// Contacts, pipeline, inspections, conversations, tasks, DNC. No live SMS/email send.

import { randomBytes } from 'node:crypto';
import * as REPORT from './photo-report.mjs';

export const LOCATION = {
  name: 'Supreme Roofing',
  legal: 'Supreme Roofing LLC',
  city: 'Palatine, IL',
  address: '200 E Northwest Hwy, Palatine, IL 60067',
  phone: '(847) 787-7363',
  web: 'https://supremeroofingus.com',
  license: 'IL #104.018326',
  timezone: 'America/Chicago',
};

export const USERS = [
  { id: 'u_polar', name: 'Polar', role: 'owner' },
  { id: 'u_setter', name: 'Setter', role: 'setter' },
  { id: 'u_inspector', name: 'Inspector', role: 'inspector' },
];

export const STAGES = [
  { id: 'new', label: 'New Lead', color: '#64748b' },
  { id: 'attempted', label: 'Attempted', color: '#7c6f64' },
  { id: 'connected', label: 'Connected', color: '#2563eb' },
  { id: 'booked', label: 'Inspection Booked', color: '#0f766e' },
  { id: 'inspected', label: 'Inspected', color: '#7c3aed' },
  { id: 'report', label: 'Report Sent', color: '#a16207' },
  { id: 'quoted', label: 'Quoted', color: '#c2410c' },
  { id: 'won', label: 'Won', color: '#15803d' },
  { id: 'lost', label: 'Lost', color: '#9ca3af' },
];

export const CALL_OUTCOMES = [
  { id: 'no_answer', label: 'No answer', stage: 'attempted' },
  { id: 'voicemail', label: 'Voicemail', stage: 'attempted' },
  { id: 'callback', label: 'Callback', stage: 'connected' },
  { id: 'not_interested', label: 'Not interested', stage: 'lost' },
  { id: 'wrong_number', label: 'Wrong number', stage: 'lost' },
  { id: 'do_not_contact', label: 'Do not contact', stage: 'lost' },
  { id: 'yes_inspection', label: 'Yes — inspection', stage: 'booked' },
];

const PREFIX = {
  contact: 'crm/contacts/',
  company: 'crm/companies/',
  opportunity: 'crm/opportunities/',
  appointment: 'crm/appointments/',
  conversation: 'crm/conversations/',
  message: 'crm/messages/',
  task: 'crm/tasks/',
  activity: 'crm/activities/',
  report: 'crm/reports/',
};

function iso() { return new Date().toISOString(); }
function nid(pre) {
  return pre + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
}
function put(db, prefix, rec) {
  rec.updatedAt = iso();
  db.docs[prefix + rec.id] = rec;
  return rec;
}
function get(db, prefix, id) {
  const rec = db.docs[prefix + id];
  return rec ? { ...rec, id: rec.id || id } : null;
}
function list(db, prefix) {
  return Object.entries(db.docs)
    .filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'))
    .map(([k, v]) => ({ ...v, id: v.id || k.slice(prefix.length) }))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}
function digits(s) { return String(s || '').replace(/\D/g, ''); }
function fullName(c) { return [c.firstName, c.lastName].filter(Boolean).join(' ').trim() || c.company || 'Sin nombre'; }
function act(db, rec) {
  const row = { id: nid('act'), at: iso(), ...rec };
  return put(db, PREFIX.activity, row);
}

export function recordEvent(db, rec) {
  return act(db, rec);
}

export function ensureThreads(db) {
  ensureSeed(db);
  for (const c of list(db, PREFIX.contact)) conversationOf(db, c.id);
  return list(db, PREFIX.conversation).length;
}

function chicagoDay(value) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(value));
  } catch {
    return String(value || '').slice(0, 10);
  }
}

export function timelineOf(db, contactId) {
  const msgs = list(db, PREFIX.message).filter((m) => m.contactId === contactId).map((m) => ({
    id: m.id, at: m.at, kind: 'message', channel: m.channel, direction: m.direction,
    text: m.body, status: m.status,
  }));
  const evs = list(db, PREFIX.activity).filter((a) => a.contactId === contactId).map((a) => ({
    id: a.id, at: a.at, kind: a.kind || 'event', text: a.text,
    opportunityId: a.opportunityId, assetId: a.assetId, href: a.href || '',
  }));
  const appts = list(db, PREFIX.appointment).filter((a) => a.contactId === contactId).map((a) => ({
    id: a.id, at: a.createdAt || a.start, kind: 'appointment', text: `${a.title} · ${a.status}`,
    start: a.start, status: a.status,
  }));
  const tasks = list(db, PREFIX.task).filter((t) => t.contactId === contactId).map((t) => ({
    id: t.id, at: t.createdAt, kind: 'task', text: t.title, status: t.status, due: t.due,
  }));
  return [...msgs, ...evs, ...appts, ...tasks].sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

export function recentEvents(db, limit = 20) {
  return list(db, PREFIX.activity).slice(0, limit).map((a) => ({
    ...a,
    contact: packContact(db, get(db, PREFIX.contact, a.contactId)),
  }));
}

const NEXT_STAGE = {
  booked: 'inspected',
  inspected: 'report',
  report: 'quoted',
  quoted: 'won',
};

export function advancePipeline(db, contactId, to, note) {
  const contact = get(db, PREFIX.contact, contactId);
  if (!contact) throw Object.assign(new Error('Contact does not exist'), { status: 404 });
  const opp = opportunityForContact(db, contactId);
  if (!opp) throw Object.assign(new Error('No open opportunity'), { status: 409 });
  const target = String(to || NEXT_STAGE[opp.stage] || '');
  if (!STAGES.some((s) => s.id === target)) throw Object.assign(new Error('Invalid stage'), { status: 400 });
  if (target === 'inspected' && !['booked', 'inspected'].includes(opp.stage)) {
    throw Object.assign(new Error('Mark inspected only after booked. Complete the appointment.'), { status: 409 });
  }
  if (target === 'report' && !['inspected', 'report'].includes(opp.stage)) {
    throw Object.assign(new Error('The report goes out after inspect.'), { status: 409 });
  }
  if (target === 'quoted' && !['report', 'quoted', 'inspected'].includes(opp.stage)) {
    throw Object.assign(new Error('Quoted after the report. No price in the book.'), { status: 409 });
  }
  if (target === 'won' && opp.stage !== 'quoted' && opp.stage !== 'won') {
    throw Object.assign(new Error('Won is a count, not money. Pass through quoted.'), { status: 409 });
  }
  if (target === 'lost') {
    setStage(db, opp, 'lost', note || 'lost');
  } else {
    setStage(db, opp, target, note || target);
  }
  if (target === 'report') {
    contact.tags = Array.from(new Set([...(contact.tags || []), 'Report sent']));
    put(db, PREFIX.contact, contact);
    appendMessage(db, {
      contactId, channel: 'note', direction: 'out',
      body: 'Photo report marked sent. No PDF or dollar amount is invented.',
      status: 'logged', by: 'u_inspector',
    });
    const open = list(db, PREFIX.task).find((t) => t.contactId === contactId && t.status !== 'done' && /report/i.test(t.title));
    if (open) {
      open.status = 'done';
      open.doneAt = iso();
      put(db, PREFIX.task, open);
    }
  }
  if (target === 'quoted') {
    appendMessage(db, {
      contactId, channel: 'note', direction: 'out',
      body: 'Quoted. No price on the record: the number lives outside this book.',
      status: 'logged', by: 'u_polar',
    });
  }
  if (target === 'won') {
    appendMessage(db, {
      contactId, channel: 'note', direction: 'out',
      body: 'Won (count only). No revenue invented.',
      status: 'logged', by: 'u_polar',
    });
  }
  return { contact: packContact(db, get(db, PREFIX.contact, contactId)), opportunity: opp };
}

export function completeTask(db, id) {
  const t = get(db, PREFIX.task, id);
  if (!t) throw Object.assign(new Error('Task does not exist'), { status: 404 });
  if (t.status === 'done') return t;
  t.status = 'done';
  t.doneAt = iso();
  put(db, PREFIX.task, t);
  if (t.contactId && /report/i.test(t.title)) {
    const opp = t.opportunityId ? get(db, PREFIX.opportunity, t.opportunityId) : opportunityForContact(db, t.contactId);
    if (opp && (opp.stage === 'inspected' || opp.stage === 'booked')) {
      try { advancePipeline(db, t.contactId, 'report', 'task: ' + t.title); } catch { /* stage gate */ }
    }
  }
  if (t.contactId) {
    appendMessage(db, {
      contactId: t.contactId, channel: 'note', direction: 'out',
      body: 'Task closed: ' + t.title,
      status: 'logged', by: 'u_polar',
    });
  }
  act(db, { kind: 'task', contactId: t.contactId, opportunityId: t.opportunityId, text: 'Task closed: ' + t.title });
  return t;
}

function reportsOf(db, contactId) {
  return list(db, PREFIX.report).filter((r) => r.contactId === contactId)
    .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
}

function latestReport(db, contactId) {
  return reportsOf(db, contactId)[0] || null;
}

function upsertReport(db, contactId, body = {}) {
  const contact = get(db, PREFIX.contact, contactId);
  if (!contact) throw Object.assign(new Error('Contact does not exist'), { status: 404 });
  const opp = opportunityForContact(db, contactId);
  const task = list(db, PREFIX.task).find((t) => t.contactId === contactId && t.status !== 'done' && /report/i.test(t.title));
  let rec = latestReport(db, contactId);
  if (!rec || rec.status === 'sent') {
    rec = {
      id: nid('rp'),
      contactId,
      createdAt: iso(),
      status: 'draft',
      photos: [],
      pages: [],
    };
  }
  const next = REPORT.normalizeReport({
    ...rec,
    ...body,
    id: rec.id,
    photos: body.photos !== undefined ? body.photos : rec.photos,
    note: body.note !== undefined ? body.note : rec.note,
    pages: body.pages !== undefined ? body.pages : rec.pages,
    status: body.status || rec.status,
    opportunityId: rec.opportunityId || opp?.id || '',
    taskId: rec.taskId || task?.id || '',
  }, contact);
  if (body.composedAt) next.composedAt = body.composedAt;
  if (body.sentAt) next.sentAt = body.sentAt;
  put(db, PREFIX.report, next);
  return next;
}

function markReportSent(db, contactId) {
  const rec = latestReport(db, contactId);
  if (!rec) throw Object.assign(new Error('No photo report on this contact yet.'), { status: 404 });
  REPORT.assertHasPhotos(rec);
  REPORT.assertComposed(rec);
  rec.status = 'sent';
  rec.sentAt = iso();
  put(db, PREFIX.report, rec);
  const opp = opportunityForContact(db, contactId);
  if (opp && (opp.stage === 'inspected' || opp.stage === 'booked')) {
    try { advancePipeline(db, contactId, 'report', 'photo report composed'); } catch { /* stage gate */ }
  }
  const open = list(db, PREFIX.task).find((t) => t.contactId === contactId && t.status !== 'done' && /report/i.test(t.title));
  if (open) completeTask(db, open.id);
  appendMessage(db, {
    contactId,
    channel: 'note',
    direction: 'out',
    body: `Photo report composed from ${rec.photos.length} inspection photo${rec.photos.length === 1 ? '' : 's'}. Logged on this thread. Not emailed — Gmail is not connected.`,
    status: 'logged',
    by: 'u_inspector',
  });
  act(db, { kind: 'report', contactId, opportunityId: rec.opportunityId, text: 'Photo report marked sent (log only)', href: '/#/contacts/' + contactId });
  return rec;
}

function findByPhone(db, phone) {
  const d = digits(phone);
  if (d.length < 7) return null;
  return list(db, PREFIX.contact).find((c) => digits(c.phone).endsWith(d) || d.endsWith(digits(c.phone))) || null;
}

function conversationOf(db, contactId) {
  let conv = list(db, PREFIX.conversation).find((c) => c.contactId === contactId);
  if (!conv) {
    conv = put(db, PREFIX.conversation, {
      id: nid('cv'),
      contactId,
      unread: 0,
      lastAt: iso(),
      lastPreview: '',
      lastChannel: 'sms',
    });
  }
  return conv;
}

function appendMessage(db, { contactId, channel, direction, body, status, by }) {
  const contact = get(db, PREFIX.contact, contactId);
  if (!contact) throw Object.assign(new Error('Contact does not exist'), { status: 404 });
  if (contact.dnc && direction === 'out' && channel !== 'note' && channel !== 'call') {
    throw Object.assign(new Error('Do-not-contact: cannot write to this number.'), { status: 409, code: 'DNC' });
  }
  const conv = conversationOf(db, contactId);
  const msg = put(db, PREFIX.message, {
    id: nid('msg'),
    conversationId: conv.id,
    contactId,
    channel: channel || 'sms',
    direction: direction || 'out',
    body: String(body || '').slice(0, 8000),
    status: status || 'logged',
    by: by || 'u_polar',
    at: iso(),
  });
  conv.lastAt = msg.at;
  conv.lastPreview = msg.body.slice(0, 140);
  conv.lastChannel = msg.channel;
  if (direction === 'in') conv.unread = (conv.unread || 0) + 1;
  put(db, PREFIX.conversation, conv);
  return { conversation: conv, message: msg };
}

function opportunityForContact(db, contactId) {
  return list(db, PREFIX.opportunity).find((o) => o.contactId === contactId && o.stage !== 'lost' && o.stage !== 'won')
    || list(db, PREFIX.opportunity).find((o) => o.contactId === contactId)
    || null;
}

function setStage(db, opp, stage, note) {
  if (!STAGES.some((s) => s.id === stage)) throw Object.assign(new Error('Invalid stage'), { status: 400 });
  opp.stage = stage;
  opp.stageAt = iso();
  put(db, PREFIX.opportunity, opp);
  act(db, { kind: 'stage', contactId: opp.contactId, opportunityId: opp.id, text: `Pipeline → ${stage}${note ? ': ' + note : ''}` });
  return opp;
}

export function ensureSeed(db) {
  db.docs ||= {};
  if (list(db, PREFIX.contact).length) return false;

  const team = { assignedTo: 'u_setter' };
  const mkC = (partial) => put(db, PREFIX.contact, {
    id: nid('ct'),
    tags: ['Demo'],
    dnc: false,
    source: 'seed',
    city: 'Palatine',
    state: 'IL',
    assignedTo: 'u_setter',
    createdAt: iso(),
    ...partial,
  });

  const jordan = mkC({
    firstName: 'Jordan', lastName: 'Hale', title: 'Property Manager', role: 'property_manager',
    company: 'Harbor Ridge Management (DEMO)', email: 'jordan.hale.demo@example.com',
    phone: '(847) 555-0142', address: '1200 W Northwest Hwy', city: 'Palatine',
    tags: ['Demo', 'Inspection booked'], source: 'queue',
  });
  const alex = mkC({
    firstName: 'Alex', lastName: 'Rivera', title: 'Facility Director', role: 'facility_director',
    company: 'North Mill Logistics (DEMO)', email: 'alex.rivera.demo@example.com',
    phone: '(847) 555-0198', address: '850 E State Pkwy', city: 'Schaumburg',
    tags: ['Demo'], source: 'queue',
  });
  const sam = mkC({
    firstName: 'Sam', lastName: 'Okonkwo', title: 'Owner of record', role: 'owner',
    company: 'OKN Holdings (DEMO)', email: 'sam.okonkwo.demo@example.com',
    phone: '(847) 555-0117', address: '44 S Dunton Ave', city: 'Arlington Heights',
    tags: ['Demo', 'Owner'], source: 'mail',
  });
  const casey = mkC({
    firstName: 'Casey', lastName: 'Nguyen', title: 'Property Manager', role: 'property_manager',
    company: 'Meadow Park Assets (DEMO)', email: 'casey.nguyen.demo@example.com',
    phone: '(847) 555-0160', address: '300 Kirchoff Rd', city: 'Rolling Meadows',
    tags: ['Demo', 'DNC'], dnc: true, dncAt: iso(), dncNote: 'Asked to be taken off the list.', source: 'queue',
  });
  const riley = mkC({
    firstName: 'Riley', lastName: 'Brooks', title: 'Facility Director', role: 'facility_director',
    company: 'Prairie Court Offices (DEMO)', email: 'riley.brooks.demo@example.com',
    phone: '(847) 555-0133', address: '2200 Hassell Rd', city: 'Hoffman Estates',
    tags: ['Demo', 'Callback'], source: 'queue',
  });
  const morgan = mkC({
    firstName: 'Morgan', lastName: 'Patel', title: 'Property Manager', role: 'property_manager',
    company: 'Des Plaines Industrial (DEMO)', email: 'morgan.patel.demo@example.com',
    phone: '(847) 555-0174', address: '1700 E Oakton St', city: 'Des Plaines',
    tags: ['Demo', 'Inspected'], source: 'web',
  });
  const taylor = mkC({
    firstName: 'Taylor', lastName: 'Singh', title: 'Owner of record', role: 'owner',
    company: 'Singh Retail Pad (DEMO)', email: 'taylor.singh.demo@example.com',
    phone: '(847) 555-0188', address: '150 McHenry Rd', city: 'Buffalo Grove',
    tags: ['Demo', 'Quoted'], source: 'referral',
  });
  const quinn = mkC({
    firstName: 'Quinn', lastName: 'Adler', title: 'Property Manager', role: 'property_manager',
    company: 'Elk Grove Commons (DEMO)', email: 'quinn.adler.demo@example.com',
    phone: '(847) 555-0121', address: '1000 Busse Rd', city: 'Elk Grove Village',
    tags: ['Demo'], source: 'queue',
  });

  const mkO = (c, stage, extra = {}) => put(db, PREFIX.opportunity, {
    id: nid('op'),
    contactId: c.id,
    name: (c.address || c.company) + ' — commercial roof',
    pipeline: 'commercial-roofing',
    stage,
    stageAt: iso(),
    monetaryValue: 0,
    propertyAddress: `${c.address}, ${c.city}, ${c.state}`,
    service: 'inspection',
    source: c.source,
    assignedTo: extra.assignedTo || team.assignedTo,
    createdAt: iso(),
    ...extra,
  });

  const oJordan = mkO(jordan, 'booked', { assignedTo: 'u_inspector' });
  mkO(alex, 'attempted');
  mkO(sam, 'new');
  mkO(casey, 'lost', { lostReason: 'do_not_contact' });
  mkO(riley, 'connected');
  mkO(morgan, 'inspected', { assignedTo: 'u_inspector' });
  mkO(taylor, 'quoted', { monetaryValue: 0 });
  mkO(quinn, 'lost', { lostReason: 'not_interested' });

  const monday = nextWeekdayIso(1, 10, 0);
  const tuesday = nextWeekdayIso(2, 14, 0);
  put(db, PREFIX.appointment, {
    id: nid('ap'),
    contactId: jordan.id,
    opportunityId: oJordan.id,
    calendarId: 'inspections',
    title: 'Commercial roof inspection',
    start: monday.start,
    end: monday.end,
    status: 'confirmed',
    windowKind: 'fixed',
    accessNote: 'Roof hatch off the mechanical room. Site contact: Jordan. Avoid 11:30–12:30 tenant lunch.',
    inspector: 'u_inspector',
    createdAt: iso(),
  });
  put(db, PREFIX.appointment, {
    id: nid('ap'),
    contactId: riley.id,
    calendarId: 'callbacks',
    title: 'Callback — asking ownership',
    start: tuesday.start,
    end: tuesday.end,
    status: 'confirmed',
    windowKind: 'fixed',
    accessNote: '',
    inspector: 'u_setter',
    createdAt: iso(),
  });

  put(db, PREFIX.task, {
    id: nid('tk'),
    contactId: riley.id,
    title: 'Callback at the time they gave',
    due: tuesday.start,
    status: 'open',
    assignedTo: 'u_setter',
    createdAt: iso(),
  });
  put(db, PREFIX.task, {
    id: nid('tk'),
    contactId: morgan.id,
    title: 'Send photo report to PM',
    due: nextWeekdayIso(3, 9, 0).start,
    status: 'open',
    assignedTo: 'u_inspector',
    createdAt: iso(),
  });

  appendMessage(db, { contactId: jordan.id, channel: 'call', direction: 'out', body: 'Outcome: yes_inspection. Fixed window Monday 10:00. Hatch access.', status: 'logged', by: 'u_setter' });
  appendMessage(db, { contactId: casey.id, channel: 'call', direction: 'in', body: 'Take me off your list.', status: 'logged', by: 'u_setter' });
  appendMessage(db, { contactId: riley.id, channel: 'sms', direction: 'out', body: '[logged, not sent] Confirming callback Tuesday 2pm Chicago.', status: 'logged', by: 'u_setter' });

  act(db, { kind: 'seed', text: 'CRM demo location seeded. All contacts tagged Demo.' });
  db.docs['crm/meta'] = { seededAt: iso(), pipeline: 'commercial-roofing', apiKey: 'sr_' + randomBytes(18).toString('hex') };
  return true;
}

export function ensureApiKey(db) {
  db.docs['crm/meta'] ||= {};
  if (!db.docs['crm/meta'].apiKey) {
    db.docs['crm/meta'].apiKey = 'sr_' + randomBytes(18).toString('hex');
    return true;
  }
  return false;
}

export function apiKeyOf(db) {
  ensureApiKey(db);
  return db.docs['crm/meta'].apiKey;
}

function nextWeekdayIso(weekday, hour, minute) {
  // weekday: 1 Mon .. 7 Sun, Chicago local, duration 60m
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });
  const now = new Date();
  for (let i = 1; i <= 8; i++) {
    const d = new Date(now.getTime() + i * 86400000);
    const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
    const map = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
    if (map[parts.weekday] === weekday) {
      const start = `${parts.year}-${parts.month}-${parts.day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-06:00`;
      const endH = hour + 1;
      const end = `${parts.year}-${parts.month}-${parts.day}T${String(endH).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-06:00`;
      return { start, end };
    }
  }
  const start = now.toISOString();
  return { start, end: new Date(now.getTime() + 3600000).toISOString() };
}

function nextBusinessSlot(hour = 10, minute = 0) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  });
  for (let i = 1; i <= 10; i++) {
    const d = new Date(Date.now() + i * 86400000);
    const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
    if (!{ Mon: 1, Tue: 1, Wed: 1, Thu: 1, Fri: 1 }[parts.weekday]) continue;
    const start = `${parts.year}-${parts.month}-${parts.day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-06:00`;
    const end = `${parts.year}-${parts.month}-${parts.day}T${String(hour + 1).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-06:00`;
    return { start, end };
  }
  return nextWeekdayIso(1, hour, minute);
}

export function packContact(db, c) {
  if (!c) return null;
  const opps = list(db, PREFIX.opportunity).filter((o) => o.contactId === c.id);
  const appts = list(db, PREFIX.appointment).filter((a) => a.contactId === c.id);
  const tasks = list(db, PREFIX.task).filter((t) => t.contactId === c.id);
  const conv = list(db, PREFIX.conversation).find((x) => x.contactId === c.id) || null;
  return {
    ...c,
    name: fullName(c),
    opportunity: opps[0] || null,
    opportunities: opps,
    nextAppointment: appts.filter((a) => a.status === 'confirmed').sort((a, b) => a.start.localeCompare(b.start))[0] || null,
    openTasks: tasks.filter((t) => t.status !== 'done').length,
    conversationId: conv?.id || null,
    unread: conv?.unread || 0,
  };
}

export function dashboard(db) {
  const contacts = list(db, PREFIX.contact);
  const opps = list(db, PREFIX.opportunity);
  const appts = list(db, PREFIX.appointment);
  const tasks = list(db, PREFIX.task);
  const convos = list(db, PREFIX.conversation);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
  const pipeline = STAGES.map((s) => ({ ...s, count: opps.filter((o) => o.stage === s.id).length }));
  return {
    location: LOCATION,
    users: USERS,
    stages: STAGES,
    outcomes: CALL_OUTCOMES,
    stats: {
      contacts: contacts.length,
      dnc: contacts.filter((c) => c.dnc).length,
      opportunities: opps.filter((o) => o.stage !== 'won' && o.stage !== 'lost').length,
      won: opps.filter((o) => o.stage === 'won').length,
      appointmentsToday: appts.filter((a) => chicagoDay(a.start) === today && a.status === 'confirmed').length,
      unread: convos.reduce((n, c) => n + (c.unread || 0), 0),
      openTasks: tasks.filter((t) => t.status !== 'done').length,
    },
    pipeline,
    tasks: tasks.filter((t) => t.status !== 'done').slice(0, 12).map((t) => ({ ...t, contact: packContact(db, get(db, PREFIX.contact, t.contactId)) })),
    upcoming: appts.filter((a) => a.status === 'confirmed').sort((a, b) => a.start.localeCompare(b.start)).slice(0, 8).map((a) => ({ ...a, contact: packContact(db, get(db, PREFIX.contact, a.contactId)) })),
    activity: recentEvents(db, 16),
  };
}

export function ingestAsset(db, asset, extra = {}) {
  ensureSeed(db);
  const audience = asset.audience || 'property_manager';
  let contact = list(db, PREFIX.contact).find((c) => c.tags?.includes('Studio inbox') && c.role === audience);
  if (!contact) {
    contact = put(db, PREFIX.contact, {
      id: nid('ct'),
      firstName: 'Studio',
      lastName: 'Inbox',
      title: audience,
      role: audience,
      company: 'Inbound from Studio',
      email: '',
      phone: LOCATION.phone,
      address: LOCATION.address,
      city: 'Palatine',
      state: 'IL',
      tags: ['Studio inbox', audience],
      dnc: false,
      source: 'studio_handoff',
      assignedTo: 'u_setter',
      createdAt: iso(),
    });
  }
  const opp = put(db, PREFIX.opportunity, {
    id: nid('op'),
    contactId: contact.id,
    name: asset.title || asset.id,
    pipeline: 'commercial-roofing',
    stage: 'new',
    stageAt: iso(),
    monetaryValue: 0,
    propertyAddress: '',
    service: asset.service || 'inspection',
    source: 'studio_handoff',
    assetId: asset.id,
    assignedTo: 'u_setter',
    opener: extra.opener || asset.memorable || '',
    createdAt: iso(),
  });
  const task = put(db, PREFIX.task, {
    id: nid('tk'),
    contactId: contact.id,
    opportunityId: opp.id,
    title: 'Open conversation: ' + (asset.title || 'approved piece'),
    due: new Date(Date.now() + 86400000).toISOString(),
    status: 'open',
    assignedTo: 'u_setter',
    createdAt: iso(),
  });
  appendMessage(db, {
    contactId: contact.id,
    channel: 'note',
    direction: 'out',
    body: `Handoff de pieza ${asset.id}: ${asset.title || ''}\n${asset.memorable || ''}`,
    status: 'logged',
    by: 'u_polar',
  });
  act(db, { kind: 'handoff', contactId: contact.id, opportunityId: opp.id, text: `Pieza ${asset.id} → oportunidad` });
  return { contact, opportunity: opp, task };
}

function createContact(db, body) {
  const phone = String(body.phone || '').trim();
  if (phone) {
    const existing = findByPhone(db, phone);
    if (existing) {
      if (existing.dnc) throw Object.assign(new Error('That number is on do-not-contact.'), { status: 409, code: 'DNC' });
      return existing;
    }
  }
  const rec = put(db, PREFIX.contact, {
    id: nid('ct'),
    firstName: String(body.firstName || '').trim(),
    lastName: String(body.lastName || '').trim(),
    title: String(body.title || '').trim(),
    role: body.role || 'property_manager',
    company: String(body.company || '').trim(),
    email: String(body.email || '').trim(),
    phone,
    address: String(body.address || '').trim(),
    city: String(body.city || 'Palatine').trim(),
    state: String(body.state || 'IL').trim(),
    postal: String(body.postal || '').trim(),
    tags: Array.isArray(body.tags) ? body.tags : ['Manual'],
    dnc: false,
    source: body.source || 'manual',
    assignedTo: body.assignedTo || 'u_setter',
    createdAt: iso(),
  });
  if (body.createOpportunity !== false) {
    put(db, PREFIX.opportunity, {
      id: nid('op'),
      contactId: rec.id,
      name: (rec.address || rec.company || fullName(rec)) + ' — commercial roof',
      pipeline: 'commercial-roofing',
      stage: 'new',
      stageAt: iso(),
      monetaryValue: 0,
      propertyAddress: [rec.address, rec.city, rec.state].filter(Boolean).join(', '),
      service: 'inspection',
      source: rec.source,
      assignedTo: rec.assignedTo,
      createdAt: iso(),
    });
  }
  conversationOf(db, rec.id);
  act(db, { kind: 'contact', contactId: rec.id, text: 'Contact created: ' + fullName(rec) });
  return rec;
}

function patchContact(db, id, body) {
  const rec = get(db, PREFIX.contact, id);
  if (!rec) throw Object.assign(new Error('Contact does not exist'), { status: 404 });
  const allow = ['firstName', 'lastName', 'title', 'role', 'company', 'email', 'phone', 'address', 'city', 'state', 'postal', 'assignedTo', 'source'];
  for (const k of allow) if (body[k] !== undefined) rec[k] = body[k];
  if (Array.isArray(body.tags)) rec.tags = body.tags;
  put(db, PREFIX.contact, rec);
  return rec;
}

function setDnc(db, id, on, note) {
  const rec = get(db, PREFIX.contact, id);
  if (!rec) throw Object.assign(new Error('Contact does not exist'), { status: 404 });
  rec.dnc = on !== false;
  rec.dncAt = rec.dnc ? iso() : null;
  rec.dncNote = rec.dnc ? String(note || 'Do not contact') : '';
  rec.tags = Array.from(new Set([...(rec.tags || []).filter((t) => t !== 'DNC'), ...(rec.dnc ? ['DNC'] : [])]));
  put(db, PREFIX.contact, rec);
  const opp = opportunityForContact(db, rec.id);
  if (rec.dnc && opp) setStage(db, opp, 'lost', 'do_not_contact');
  act(db, { kind: 'dnc', contactId: rec.id, text: rec.dnc ? 'Marked do-not-contact' : 'DNC cleared' });
  return rec;
}

function logCall(db, contactId, body) {
  const contact = get(db, PREFIX.contact, contactId);
  if (!contact) throw Object.assign(new Error('Contact does not exist'), { status: 404 });
  const outcome = CALL_OUTCOMES.find((o) => o.id === body.outcome);
  if (!outcome) throw Object.assign(new Error('Invalid outcome. Use: ' + CALL_OUTCOMES.map((o) => o.id).join(', ')), { status: 400 });
  if (contact.dnc && outcome.id !== 'do_not_contact') {
    throw Object.assign(new Error('This contact is on do-not-contact. Do not call.'), { status: 409, code: 'DNC' });
  }
  const note = String(body.note || '').trim();
  appendMessage(db, {
    contactId,
    channel: 'call',
    direction: 'out',
    body: `Outcome: ${outcome.id}${note ? '. ' + note : ''}${body.callbackAt ? '. Callback: ' + body.callbackAt : ''}`,
    status: 'logged',
    by: body.by || 'u_setter',
  });
  let opp = opportunityForContact(db, contactId);
  if (!opp) {
    opp = put(db, PREFIX.opportunity, {
      id: nid('op'),
      contactId,
      name: (contact.address || fullName(contact)) + ' — commercial roof',
      pipeline: 'commercial-roofing',
      stage: 'new',
      stageAt: iso(),
      monetaryValue: 0,
      propertyAddress: [contact.address, contact.city, contact.state].filter(Boolean).join(', '),
      service: 'inspection',
      source: 'call',
      assignedTo: 'u_setter',
      createdAt: iso(),
    });
  }
  if (outcome.id === 'do_not_contact') setDnc(db, contactId, true, note || 'Asked on the call');
  else setStage(db, opp, outcome.stage, outcome.id);

  let appointment = null;
  let task = null;
  if (outcome.id === 'yes_inspection') {
    const slot = nextBusinessSlot(10, 0);
    const start = body.start || slot.start;
    const end = body.end || (body.start ? new Date(new Date(start).getTime() + 3600000).toISOString() : slot.end);
    appointment = put(db, PREFIX.appointment, {
      id: nid('ap'),
      contactId,
      opportunityId: opp.id,
      calendarId: 'inspections',
      title: 'Commercial roof inspection',
      start,
      end,
      status: 'confirmed',
      windowKind: body.windowKind === 'flexible' ? 'flexible' : 'fixed',
      accessNote: String(body.accessNote || note || '').slice(0, 1000),
      inspector: 'u_inspector',
      createdAt: iso(),
    });
    contact.tags = Array.from(new Set([...(contact.tags || []), 'Inspection booked']));
    put(db, PREFIX.contact, contact);
  }
  if (outcome.id === 'callback') {
    if (!body.callbackAt) throw Object.assign(new Error('Callback needs the time they gave.'), { status: 400 });
    task = put(db, PREFIX.task, {
      id: nid('tk'),
      contactId,
      opportunityId: opp.id,
      title: 'Callback',
      due: body.callbackAt,
      status: 'open',
      assignedTo: 'u_setter',
      createdAt: iso(),
    });
  }
  act(db, { kind: 'call', contactId, opportunityId: opp.id, text: `Call: ${outcome.label || outcome.id}` });
  return { contact: packContact(db, contact), opportunity: opp, appointment, task, outcome };
}

function completeAppointment(db, id, body) {
  const ap = get(db, PREFIX.appointment, id);
  if (!ap) throw Object.assign(new Error('Appointment does not exist'), { status: 404 });
  ap.status = body.status === 'cancelled' || body.status === 'noshow' ? body.status : 'showed';
  ap.completedNote = String(body.note || '').slice(0, 2000);
  put(db, PREFIX.appointment, ap);
  if (ap.status === 'showed' && ap.contactId) {
    const contact = get(db, PREFIX.contact, ap.contactId);
    if (contact) {
      contact.tags = Array.from(new Set([...(contact.tags || []), 'Inspected']));
      put(db, PREFIX.contact, contact);
    }
    const opp = ap.opportunityId ? get(db, PREFIX.opportunity, ap.opportunityId) : opportunityForContact(db, ap.contactId);
    if (opp) setStage(db, opp, 'inspected', 'inspection completed');
    appendMessage(db, {
      contactId: ap.contactId,
      channel: 'note',
      direction: 'out',
      body: `Inspection marked done${ap.completedNote ? ': ' + ap.completedNote : ''}. Next: photo report.`,
      status: 'logged',
      by: 'u_inspector',
    });
    const hasReport = list(db, PREFIX.task).some((t) => t.contactId === ap.contactId && t.status !== 'done' && /report/i.test(t.title));
    if (!hasReport) {
      put(db, PREFIX.task, {
        id: nid('tk'),
        contactId: ap.contactId,
        opportunityId: ap.opportunityId || '',
        title: 'Send photo report to PM',
        due: new Date(Date.now() + 86400000).toISOString(),
        status: 'open',
        assignedTo: 'u_inspector',
        createdAt: iso(),
      });
    }
    act(db, { kind: 'inspection', contactId: ap.contactId, opportunityId: ap.opportunityId, text: 'Inspection completed → inspected' });
  }
  if (ap.status === 'cancelled' || ap.status === 'noshow') {
    act(db, { kind: 'appointment', contactId: ap.contactId, text: `Appointment ${ap.status}` });
  }
  return ap;
}

function bookForm(db, body) {
  const name = String(body.name || '').trim();
  const phone = String(body.phone || '').trim();
  const email = String(body.email || '').trim();
  const address = String(body.address || '').trim();
  if (!name) throw Object.assign(new Error('Name is required.'), { status: 400 });
  if (!phone && !email) throw Object.assign(new Error('Email or phone is required.'), { status: 400 });
  if (!address) throw Object.assign(new Error('Inspection is of a roof: address is required.'), { status: 400 });
  if (phone) {
    const existing = findByPhone(db, phone);
    if (existing?.dnc) throw Object.assign(new Error('This number is marked do-not-contact. Do not book.'), { status: 409, code: 'DNC' });
  }
  const parts = name.split(/\s+/);
  const contact = createContact(db, {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
    title: body.role || '',
    role: body.role === 'owner' ? 'owner' : body.role === 'facility_director' ? 'facility_director' : 'property_manager',
    email,
    phone,
    address,
    city: body.city || 'Palatine',
    state: 'IL',
    source: 'web_form',
    tags: ['Web form'],
  });
  const start = body.start || nextBusinessSlot(10, 0).start;
  const call = logCall(db, contact.id, {
    outcome: 'yes_inspection',
    note: body.access || 'Web form: inspection requested.',
    windowKind: body.windowKind || 'flexible',
    accessNote: body.access || '',
    start,
    by: 'web_form',
  });
  return { ok: true, contact: packContact(db, get(db, PREFIX.contact, contact.id)), appointment: call.appointment };
}

function search(db, q) {
  const needle = String(q || '').trim().toLowerCase();
  if (!needle) return { contacts: [], opportunities: [] };
  const contacts = list(db, PREFIX.contact).filter((c) => {
    const blob = [c.firstName, c.lastName, c.company, c.email, c.phone, c.address, c.city, ...(c.tags || [])].join(' ').toLowerCase();
    return blob.includes(needle);
  }).slice(0, 20).map((c) => packContact(db, c));
  const opportunities = list(db, PREFIX.opportunity).filter((o) => (o.name + ' ' + (o.propertyAddress || '')).toLowerCase().includes(needle)).slice(0, 10);
  return { contacts, opportunities };
}

function messagesOf(db, conversationId) {
  return list(db, PREFIX.message)
    .filter((m) => m.conversationId === conversationId)
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

export async function handleCrm({ req, res, pathname, method, urlObj, db, saveNow, sendJson, readJsonBody, preBody }) {
  ensureSeed(db);
  const rest = pathname.slice('/api/crm'.length) || '/';
  const body = method === 'GET' || method === 'HEAD' ? {} : (preBody !== undefined ? preBody : await readJsonBody(req));
  const ok = (data) => sendJson(res, 200, data);
  const err = (e) => sendJson(res, e.status || 400, { error: e.message, code: e.code || '' });

  try {
    if (rest === '/bootstrap' && method === 'GET') {
      const keyChanged = ensureApiKey(db);
      ensureThreads(db);
      if (keyChanged) saveNow();
      return ok({
        location: LOCATION,
        users: USERS,
        stages: STAGES,
        outcomes: CALL_OUTCOMES,
        calendars: [
          { id: 'inspections', name: 'Inspections' },
          { id: 'callbacks', name: 'Callbacks' },
        ],
        apiKey: apiKeyOf(db),
        channels: ['instagram', 'tiktok', 'youtube'],
      });
    }
    if (rest === '/dashboard' && method === 'GET') {
      ensureThreads(db);
      return ok(dashboard(db));
    }
    if (rest === '/search' && method === 'GET') return ok(search(db, urlObj.searchParams.get('q')));
    if (rest === '/events' && method === 'GET') return ok({ events: recentEvents(db, Number(urlObj.searchParams.get('limit')) || 30) });
    if (rest === '/timeline' && method === 'GET') {
      const cid = urlObj.searchParams.get('contactId');
      if (!cid) return sendJson(res, 400, { error: 'contactId required' });
      return ok({ contact: packContact(db, get(db, PREFIX.contact, cid)), timeline: timelineOf(db, cid) });
    }

    if (rest === '/contacts' && method === 'GET') {
      const q = (urlObj.searchParams.get('q') || '').toLowerCase();
      const smart = urlObj.searchParams.get('smart') || 'all';
      let rows = list(db, PREFIX.contact);
      if (smart === 'dnc') rows = rows.filter((c) => c.dnc);
      else if (smart === 'booked') rows = rows.filter((c) => (c.tags || []).includes('Inspection booked'));
      else if (smart === 'demo') rows = rows.filter((c) => (c.tags || []).includes('Demo'));
      else if (smart === 'inbox') rows = rows.filter((c) => (c.tags || []).includes('Studio inbox'));
      else if (smart === 'web') rows = rows.filter((c) => c.source === 'web_form');
      else if (smart === 'leads') rows = rows.filter((c) => c.source === 'leads_session' || (c.tags || []).includes('Leads'));
      else if (smart === 'review') {
        rows = rows.filter((c) => {
          const st = packContact(db, c)?.opportunity?.stage;
          return (c.tags || []).includes('Review asked') || ['inspected', 'report', 'quoted', 'won'].includes(st);
        });
      }
      if (q) rows = rows.filter((c) => [c.firstName, c.lastName, c.company, c.phone, c.email, c.address, c.city].join(' ').toLowerCase().includes(q));
      return ok({ contacts: rows.map((c) => packContact(db, c)) });
    }
    if (rest === '/contacts' && method === 'POST') {
      const rec = createContact(db, body);
      saveNow();
      return ok({ ok: true, contact: packContact(db, rec) });
    }
    const oneC = rest.match(/^\/contacts\/([^/]+)$/);
    if (oneC && method === 'GET') {
      const rec = get(db, PREFIX.contact, oneC[1]);
      if (!rec) return sendJson(res, 404, { error: 'Contact does not exist' });
      const conv = conversationOf(db, rec.id);
      saveNow();
      return ok({
        contact: packContact(db, rec),
        messages: messagesOf(db, conv.id),
        activities: list(db, PREFIX.activity).filter((a) => a.contactId === rec.id).slice(0, 40),
        appointments: list(db, PREFIX.appointment).filter((a) => a.contactId === rec.id),
        tasks: list(db, PREFIX.task).filter((t) => t.contactId === rec.id),
        timeline: timelineOf(db, rec.id),
        report: latestReport(db, rec.id),
      });
    }
    if (oneC && (method === 'PATCH' || method === 'PUT')) {
      const rec = patchContact(db, oneC[1], body);
      saveNow();
      return ok({ ok: true, contact: packContact(db, rec) });
    }
    const dncR = rest.match(/^\/contacts\/([^/]+)\/dnc$/);
    if (dncR && method === 'POST') {
      const rec = setDnc(db, dncR[1], body.on !== false, body.note);
      saveNow();
      return ok({ ok: true, contact: packContact(db, rec) });
    }
    const callR = rest.match(/^\/contacts\/([^/]+)\/call$/);
    if (callR && method === 'POST') {
      const out = logCall(db, callR[1], body);
      saveNow();
      return ok({ ok: true, ...out });
    }
    const revR = rest.match(/^\/contacts\/([^/]+)\/review-ask$/);
    if (revR && method === 'POST') {
      const rec = get(db, PREFIX.contact, revR[1]);
      if (!rec) return sendJson(res, 404, { error: 'Contact does not exist' });
      if (rec.dnc) return sendJson(res, 409, { error: 'Do-not-contact: do not ask for a review.', code: 'DNC' });
      rec.tags = Array.from(new Set([...(rec.tags || []), 'Review asked']));
      put(db, PREFIX.contact, rec);
      const task = put(db, PREFIX.task, {
        id: nid('tk'),
        contactId: rec.id,
        title: 'Ask for Google review',
        due: new Date(Date.now() + 86400000).toISOString(),
        status: 'open',
        assignedTo: rec.assignedTo || 'u_setter',
        createdAt: iso(),
      });
      appendMessage(db, {
        contactId: rec.id,
        channel: 'note',
        direction: 'out',
        body: 'Review task logged. Do not invent a Google rating. Ask in person or by the channel they already use: https://www.google.com/search?q=Supreme+Roofing+Palatine+IL+reviews',
        status: 'logged',
        by: 'u_polar',
      });
      saveNow();
      return ok({ ok: true, contact: packContact(db, rec), task, google: 'https://www.google.com/search?q=Supreme+Roofing+Palatine+IL+reviews' });
    }
    const reportGet = rest.match(/^\/contacts\/([^/]+)\/report$/);
    if (reportGet && method === 'GET') {
      const rec = get(db, PREFIX.contact, reportGet[1]);
      if (!rec) return sendJson(res, 404, { error: 'Contact does not exist' });
      return ok({ report: latestReport(db, rec.id), contact: packContact(db, rec) });
    }
    if (reportGet && method === 'POST') {
      const rec = upsertReport(db, reportGet[1], body);
      saveNow();
      return ok({ ok: true, report: rec });
    }
    const reportSend = rest.match(/^\/contacts\/([^/]+)\/report\/send$/);
    if (reportSend && method === 'POST') {
      const rec = markReportSent(db, reportSend[1]);
      saveNow();
      return ok({ ok: true, report: rec, emailed: false, note: 'Logged on the thread. Gmail is not connected.' });
    }
    const advR = rest.match(/^\/contacts\/([^/]+)\/advance$/);
    if (advR && method === 'POST') {
      const out = advancePipeline(db, advR[1], body.to, body.note);
      saveNow();
      return ok({ ok: true, ...out });
    }

    if (rest === '/opportunities' && method === 'GET') {
      const rows = list(db, PREFIX.opportunity).map((o) => ({ ...o, contact: packContact(db, get(db, PREFIX.contact, o.contactId)) }));
      return ok({ pipeline: 'commercial-roofing', stages: STAGES, opportunities: rows });
    }
    if (rest === '/opportunities' && method === 'POST') {
      const contact = get(db, PREFIX.contact, body.contactId);
      if (!contact) return sendJson(res, 404, { error: 'Contact does not exist' });
      const opp = put(db, PREFIX.opportunity, {
        id: nid('op'),
        contactId: contact.id,
        name: String(body.name || contact.address || fullName(contact)),
        pipeline: 'commercial-roofing',
        stage: STAGES.some((s) => s.id === body.stage) ? body.stage : 'new',
        stageAt: iso(),
        monetaryValue: Number(body.monetaryValue) || 0,
        propertyAddress: body.propertyAddress || [contact.address, contact.city, contact.state].filter(Boolean).join(', '),
        service: body.service || 'inspection',
        source: body.source || 'manual',
        assignedTo: body.assignedTo || contact.assignedTo,
        createdAt: iso(),
      });
      saveNow();
      return ok({ ok: true, opportunity: opp });
    }
    const oneO = rest.match(/^\/opportunities\/([^/]+)$/);
    if (oneO && (method === 'PATCH' || method === 'PUT')) {
      const opp = get(db, PREFIX.opportunity, oneO[1]);
      if (!opp) return sendJson(res, 404, { error: 'Opportunity does not exist' });
      if (body.stage) setStage(db, opp, body.stage, body.note);
      if (body.name) opp.name = body.name;
      if (body.monetaryValue !== undefined) opp.monetaryValue = Number(body.monetaryValue) || 0;
      if (body.assignedTo) opp.assignedTo = body.assignedTo;
      put(db, PREFIX.opportunity, opp);
      saveNow();
      return ok({ ok: true, opportunity: opp });
    }

    if (rest === '/appointments' && method === 'GET') {
      const rows = list(db, PREFIX.appointment).map((a) => ({ ...a, contact: packContact(db, get(db, PREFIX.contact, a.contactId)) }));
      return ok({ appointments: rows, calendars: [{ id: 'inspections', name: 'Inspections' }, { id: 'callbacks', name: 'Callbacks' }] });
    }
    if (rest === '/appointments' && method === 'POST') {
      const contact = get(db, PREFIX.contact, body.contactId);
      if (!contact) return sendJson(res, 404, { error: 'Contact does not exist' });
      if (contact.dnc) return sendJson(res, 409, { error: 'Do-not-contact: do not book.', code: 'DNC' });
      const slot = nextBusinessSlot(10, 0);
      const start = body.start || slot.start;
      const ap = put(db, PREFIX.appointment, {
        id: nid('ap'),
        contactId: contact.id,
        opportunityId: body.opportunityId || opportunityForContact(db, contact.id)?.id || '',
        calendarId: body.calendarId || 'inspections',
        title: body.title || 'Commercial roof inspection',
        start,
        end: body.end || (body.start ? new Date(new Date(start).getTime() + 3600000).toISOString() : slot.end),
        status: 'confirmed',
        windowKind: body.windowKind || 'fixed',
        accessNote: String(body.accessNote || ''),
        inspector: body.inspector || 'u_inspector',
        createdAt: iso(),
      });
      const opp = ap.opportunityId ? get(db, PREFIX.opportunity, ap.opportunityId) : null;
      if (opp && ap.calendarId === 'inspections') setStage(db, opp, 'booked', 'appointment created');
      appendMessage(db, {
        contactId: contact.id,
        channel: 'note',
        direction: 'out',
        body: `Appointment ${ap.title} · ${ap.start}${ap.accessNote ? ' · ' + ap.accessNote : ''}`,
        status: 'logged',
        by: 'u_setter',
      });
      act(db, { kind: 'appointment', contactId: contact.id, opportunityId: ap.opportunityId, text: 'Appointment created: ' + ap.title });
      saveNow();
      return ok({ ok: true, appointment: ap });
    }
    const doneA = rest.match(/^\/appointments\/([^/]+)\/complete$/);
    if (doneA && method === 'POST') {
      const ap = completeAppointment(db, doneA[1], body);
      saveNow();
      return ok({ ok: true, appointment: ap });
    }
    const oneA = rest.match(/^\/appointments\/([^/]+)$/);
    if (oneA && (method === 'PATCH' || method === 'PUT')) {
      const ap = get(db, PREFIX.appointment, oneA[1]);
      if (!ap) return sendJson(res, 404, { error: 'Appointment does not exist' });
      if (body.start) ap.start = body.start;
      if (body.end) ap.end = body.end;
      if (body.status) ap.status = body.status;
      if (body.accessNote !== undefined) ap.accessNote = body.accessNote;
      put(db, PREFIX.appointment, ap);
      saveNow();
      return ok({ ok: true, appointment: ap });
    }

    if (rest === '/conversations' && method === 'GET') {
      const rows = list(db, PREFIX.conversation).map((cv) => ({ ...cv, contact: packContact(db, get(db, PREFIX.contact, cv.contactId)) }));
      rows.sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));
      return ok({ conversations: rows });
    }
    const oneCv = rest.match(/^\/conversations\/([^/]+)$/);
    if (oneCv && method === 'GET') {
      const cv = get(db, PREFIX.conversation, oneCv[1]);
      if (!cv) return sendJson(res, 404, { error: 'Conversation does not exist' });
      cv.unread = 0;
      put(db, PREFIX.conversation, cv);
      saveNow();
      return ok({ conversation: { ...cv, contact: packContact(db, get(db, PREFIX.contact, cv.contactId)) }, messages: messagesOf(db, cv.id) });
    }
    const msgR = rest.match(/^\/conversations\/([^/]+)\/messages$/);
    if (msgR && method === 'POST') {
      const cv = get(db, PREFIX.conversation, msgR[1]);
      if (!cv) return sendJson(res, 404, { error: 'Conversation does not exist' });
      const out = appendMessage(db, {
        contactId: cv.contactId,
        channel: body.channel || 'sms',
        direction: body.direction || 'out',
        body: body.body,
        status: 'logged',
        by: body.by || 'u_polar',
      });
      saveNow();
      return ok({ ok: true, ...out, warning: 'Logged. No Twilio/Gmail send: this did not leave the machine.' });
    }

    if (rest === '/tasks' && method === 'GET') return ok({ tasks: list(db, PREFIX.task).map((t) => ({ ...t, contact: packContact(db, get(db, PREFIX.contact, t.contactId)) })) });
    if (rest === '/tasks' && method === 'POST') {
      const t = put(db, PREFIX.task, {
        id: nid('tk'),
        contactId: body.contactId || '',
        opportunityId: body.opportunityId || '',
        title: String(body.title || 'Task').slice(0, 200),
        due: body.due || new Date(Date.now() + 86400000).toISOString(),
        status: 'open',
        assignedTo: body.assignedTo || 'u_setter',
        createdAt: iso(),
      });
      saveNow();
      return ok({ ok: true, task: t });
    }
    const oneT = rest.match(/^\/tasks\/([^/]+)$/);
    if (oneT && (method === 'PATCH' || method === 'PUT')) {
      const t = get(db, PREFIX.task, oneT[1]);
      if (!t) return sendJson(res, 404, { error: 'Task does not exist' });
      if (body.status) t.status = body.status;
      if (body.title) t.title = body.title;
      if (body.due) t.due = body.due;
      put(db, PREFIX.task, t);
      saveNow();
      return ok({ ok: true, task: t });
    }
    const doneT = rest.match(/^\/tasks\/([^/]+)\/complete$/);
    if (doneT && method === 'POST') {
      const t = completeTask(db, doneT[1]);
      saveNow();
      return ok({ ok: true, task: t });
    }

    if (rest === '/forms/inspection' && method === 'POST') {
      const out = bookForm(db, body);
      saveNow();
      return ok(out);
    }
    if (rest === '/ingest' && method === 'POST') {
      if (!body.asset) return sendJson(res, 400, { error: 'Falta asset' });
      const out = ingestAsset(db, body.asset, body);
      saveNow();
      return ok({ ok: true, ...out });
    }

    return sendJson(res, 404, { error: 'Unknown CRM route: ' + rest });
  } catch (e) {
    return err(e);
  }
}

export const _internal = { list, get, PREFIX, findByPhone, logCall, setDnc, bookForm, createContact, upsertReport, latestReport, markReportSent, reportsOf };
