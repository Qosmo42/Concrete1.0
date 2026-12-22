import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureSeed, _internal as crm } from '../tools/crm.mjs';
import { normalizeReport, assertHasPhotos, assertComposed, coverFacts, DISCLAIMER } from '../tools/photo-report.mjs';

function db() { return { docs: {} }; }

test('PR-01 photos without a FILE_ id are dropped; empty report cannot compose', () => {
  const row = normalizeReport({ photos: [{ caption: 'Invented leak' }, { fileId: 'not-a-file' }] }, { id: 'ct1' });
  assert.equal(row.photos.length, 0);
  assert.throws(() => assertHasPhotos(row), /photo/i);
});

test('PR-02 captions stay operator text and disclaimer refuses invented damage', () => {
  const row = normalizeReport({
    photos: [{ fileId: 'FILE_ABC123', caption: 'North drain as photographed' }],
  }, { company: 'Acme PM', address: '1 Main', city: 'Palatine', state: 'IL' });
  assert.equal(row.photos[0].caption, 'North drain as photographed');
  const facts = coverFacts(row, { company: 'Acme PM' });
  assert.match(facts.disclaimer, /is invented/i);
  assert.equal(facts.disclaimer, DISCLAIMER);
  assert.doesNotMatch(facts.title, /leak|\$|million/i);
});

test('PR-03 send without composed pages is refused', () => {
  const row = normalizeReport({ photos: [{ fileId: 'FILE_ABC123' }], pages: [] });
  assert.throws(() => assertComposed(row), /compose/i);
});

test('CRM-10 mark sent needs photos and composed pages, then logs report without email', () => {
  const d = db();
  ensureSeed(d);
  const morgan = crm.list(d, crm.PREFIX.contact).find((c) => c.firstName === 'Morgan');
  assert.ok(morgan);
  assert.throws(() => crm.markReportSent(d, morgan.id), /report/i);
  crm.upsertReport(d, morgan.id, {
    photos: [{ fileId: 'FILE_ABC123', caption: 'North drain', area: 'drain' }],
  });
  assert.throws(() => crm.markReportSent(d, morgan.id), /compose/i);
  const rec = crm.upsertReport(d, morgan.id, {
    photos: [{ fileId: 'FILE_ABC123', caption: 'North drain', area: 'drain' }],
    pages: [{ fileId: 'FILE_PAGE1', kind: 'cover' }],
    status: 'composed',
  });
  assert.equal(rec.pages.length, 1);
  const sent = crm.markReportSent(d, morgan.id);
  assert.equal(sent.status, 'sent');
  const opp = crm.list(d, crm.PREFIX.opportunity).find((o) => o.contactId === morgan.id);
  assert.equal(opp.stage, 'report');
});
