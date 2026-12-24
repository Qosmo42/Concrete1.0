import { describe, it, expect } from 'vitest';
import { complianceProblem, expiryLabel, findActiveDuplicate, nextVersion } from '../../lib/agreementRules';

const today = new Date(2026, 11, 21);
const row = { id: '1', partner_name: 'City  Hospital', partner_category: 'Hospital', status: 'Signed', valid_until: '2027-01-10' };

describe('agreement rules', () => {
  it('labels expiry windows', () => {
    expect(expiryLabel('2026-12-28', today)).toBe('Expires within 7 days');
    expect(expiryLabel('2027-01-20', today)).toBe('Expires within 30 days');
    expect(expiryLabel('2027-02-19', today)).toBe('Expires within 60 days');
    expect(expiryLabel('2027-02-20', today)).toBeNull();
    expect(expiryLabel('2026-12-20', today)).toBe('MOU validity over');
  });
  it('finds only live duplicates', () => {
    expect(findActiveDuplicate([row], 'city hospital ', 'Hospital', [], today)).toBe(row);
    expect(findActiveDuplicate([row], 'city hospital', 'Hospital', ['1'], today)).toBeUndefined();
    expect(findActiveDuplicate([{ ...row, status: 'Draft' }], 'city hospital', 'Hospital', [], today)).toBeUndefined();
  });
  it('bumps versions', () => expect(nextVersion('v1.3')).toBe('v2.0'));
  it('requires a stamp decision', () => {
    const f = { notice_period_days: '30', governing_law: 'India', jurisdiction: 'Lucknow' };
    expect(complianceProblem(f)).toMatch(/e-stamp/);
    expect(complianceProblem({ ...f, estamp_not_required: 'yes' })).toBeNull();
    expect(complianceProblem({ ...f, estamp_number: 'IN-1', estamp_file_path: 'estamps/a.pdf' })).toBeNull();
  });
});