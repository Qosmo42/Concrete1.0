import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFromHtml, parseLeadJson, gateCandidate, mergeFill, missingFields,
  isAllowedSourceUrl, inTerritory, normalizeCandidate, trustPageOnly,
} from '../tools/leads.mjs';

test('LD-01 extract phone and email from a public contact page, never invents', () => {
  const html = `<html><body>
    <a href="tel:8477871111">Call</a>
    <a href="mailto:pm@northshoreprops.example">Email</a>
    <p>200 Northwest Hwy, Palatine</p>
  </body></html>`;
  const fill = extractFromHtml(html, 'https://northshoreprops.example/contact');
  assert.equal(fill.phone, '(847) 787-1111');
  assert.equal(fill.email, 'pm@northshoreprops.example');
  assert.equal(fill.website, 'https://northshoreprops.example');
});

test('LD-02 candidates without a citation are dropped', () => {
  const rows = parseLeadJson({
    candidates: [
      { company: 'Ghost LLC', phone: '8475550100', city: 'Palatine', state: 'IL' },
      { company: 'Real PM', sourceUrl: 'https://realpm.example/about', city: 'Palatine', state: 'IL', phone: '8475550199' },
    ],
  });
  const gated = rows.map((r) => gateCandidate(r, []));
  assert.equal(gated[0].status, 'skipped');
  assert.match(gated[0].reason, /citation|source/i);
  assert.equal(gated[1].status, 'proposed');
});

test('LD-03 DNC phone is blocked and LinkedIn URLs are not allowed', () => {
  assert.equal(isAllowedSourceUrl('https://www.linkedin.com/company/x'), false);
  assert.equal(isAllowedSourceUrl('https://acme-pm.com/contact'), true);
  const row = normalizeCandidate({
    company: 'Acme PM', phone: '8475550199', sourceUrl: 'https://acme-pm.com', city: 'Palatine', state: 'IL',
  });
  const hit = gateCandidate(row, [{ id: 'ct1', phone: '(847) 555-0199', dnc: true, firstName: 'Pat' }]);
  assert.equal(hit.status, 'dnc');
});

test('LD-04 Playwright fill only writes empty fields from the page', () => {
  const row = normalizeCandidate({
    company: 'Acme PM', sourceUrl: 'https://acme-pm.com', city: 'Palatine', state: 'IL',
  });
  assert.ok(missingFields(row).includes('phone'));
  const filled = mergeFill(row, { phone: '8475550123', email: 'hello@acme-pm.com' });
  assert.equal(filled.phone, '(847) 555-0123');
  assert.equal(filled.status, 'proposed');
  const keep = mergeFill({ ...filled, phone: '(847) 555-0999' }, { phone: '8470000000' });
  assert.equal(keep.phone, '(847) 555-0999');
});

test('LD-06 engine-proposed phones are dropped until the page confirms them', () => {
  const row = trustPageOnly(normalizeCandidate({
    company: 'Invented Park', phone: '8475550100', email: 'pm@invented.example',
    sourceUrl: 'https://invented.example', city: 'Palatine', state: 'IL',
  }));
  assert.equal(row.phone, '');
  assert.equal(row.email, '');
  assert.ok(row.missing.includes('phone'));
});

test('LD-05 territory is Illinois northwest suburbs', () => {
  assert.equal(inTerritory('Palatine', 'IL'), true);
  assert.equal(inTerritory('Dallas', 'TX'), false);
  const far = gateCandidate(normalizeCandidate({
    company: 'TX PM', sourceUrl: 'https://txpm.example', city: 'Dallas', state: 'TX',
  }), []);
  assert.equal(far.status, 'skipped');
});
