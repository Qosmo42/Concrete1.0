import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureSeed, ensureApiKey, apiKeyOf, ingestAsset, completeTask, timelineOf, ensureThreads, _internal as crm } from '../tools/crm.mjs';

function db() { return { docs: {} }; }

test('CRM-01 seed creates demo contacts and a DNC record', () => {
  const d = db();
  assert.equal(ensureSeed(d), true);
  assert.equal(ensureSeed(d), false);
  const contacts = crm.list(d, crm.PREFIX.contact);
  assert.ok(contacts.length >= 8);
  assert.ok(contacts.every((c) => (c.tags || []).includes('Demo') || c.dnc));
  assert.ok(contacts.some((c) => c.dnc));
});

test('CRM-02 DNC blocks outbound SMS and form on that number', () => {
  const d = db();
  ensureSeed(d);
  const casey = crm.list(d, crm.PREFIX.contact).find((c) => c.dnc);
  assert.throws(() => {
    crm.logCall(d, casey.id, { outcome: 'no_answer' });
  }, /do-not-contact/i);
  assert.throws(() => {
    crm.bookForm(d, { name: 'X', phone: casey.phone, address: '1 Main', email: 'x@example.com' });
  }, /do-not-contact/i);
});

test('CRM-03 yes_inspection books a calendar slot and moves the pipeline', () => {
  const d = db();
  ensureSeed(d);
  const sam = crm.list(d, crm.PREFIX.contact).find((c) => c.firstName === 'Sam');
  const out = crm.logCall(d, sam.id, {
    outcome: 'yes_inspection',
    note: 'Hatch off the warehouse. Flexible weekday.',
    windowKind: 'flexible',
    start: '2026-12-22T16:00:00.000Z',
  });
  assert.equal(out.opportunity.stage, 'booked');
  assert.equal(out.appointment.calendarId, 'inspections');
  assert.match(out.appointment.accessNote, /Hatch/);
});

test('CRM-04 callback without a time is refused', () => {
  const d = db();
  ensureSeed(d);
  const alex = crm.list(d, crm.PREFIX.contact).find((c) => c.firstName === 'Alex');
  assert.throws(() => crm.logCall(d, alex.id, { outcome: 'callback' }), /time they gave/i);
});

test('CRM-05 web form creates contact + booked inspection', () => {
  const d = db();
  ensureSeed(d);
  const out = crm.bookForm(d, {
    name: 'Pat Demo',
    role: 'property_manager',
    email: 'pat.demo@example.com',
    phone: '(847) 555-0404',
    address: '9 N Smith St',
    city: 'Palatine',
    access: 'Lockbox on the south dock',
  });
  assert.equal(out.ok, true);
  assert.equal(out.contact.dnc, false);
  assert.equal(out.appointment.status, 'confirmed');
});

test('CRM-06 studio handoff creates a setter task and opportunity', () => {
  const d = db();
  const out = ingestAsset(d, { id: 'AST-TEST', title: 'Drain check reel', audience: 'facility_director', service: 'tpo', memorable: 'Clear the drains before freeze-thaw.' });
  assert.equal(out.opportunity.assetId, 'AST-TEST');
  assert.equal(out.opportunity.stage, 'new');
  assert.match(out.task.title, /Drain check/i);
});

test('CRM-07 api key is sticky and prefixed', () => {
  const d = db();
  ensureSeed(d);
  const k = apiKeyOf(d);
  assert.match(k, /^sr_[a-f0-9]{36}$/);
  assert.equal(apiKeyOf(d), k);
  assert.equal(ensureApiKey(d), false);
});

test('CRM-08 every contact gets a conversation thread', () => {
  const d = db();
  ensureSeed(d);
  const n = ensureThreads(d);
  const contacts = crm.list(d, crm.PREFIX.contact);
  assert.equal(n, contacts.length);
  assert.ok(contacts.every((c) => crm.list(d, crm.PREFIX.conversation).some((cv) => cv.contactId === c.id)));
});

test('CRM-09 completing the photo-report task advances inspected → report', () => {
  const d = db();
  ensureSeed(d);
  const morgan = crm.list(d, crm.PREFIX.contact).find((c) => c.firstName === 'Morgan');
  const task = crm.list(d, crm.PREFIX.task).find((t) => t.contactId === morgan.id && /report/i.test(t.title));
  assert.ok(task);
  completeTask(d, task.id);
  const opp = crm.list(d, crm.PREFIX.opportunity).find((o) => o.contactId === morgan.id);
  assert.equal(opp.stage, 'report');
  const tl = timelineOf(d, morgan.id);
  assert.ok(tl.some((x) => /report/i.test(x.text || '') || x.kind === 'task'));
});
