// Business rules for MOUs (pure functions, unit tested).
export interface RuleRow {
  id: string;
  partner_name: string;
  partner_category?: string | null;
  status: string | null;
  valid_until: string | null;
}

/** Whole days from today to an ISO date (negative once past). */
export const daysLeft = (validUntil: string | null, today = new Date()): number | null => {
  if (!validUntil) return null;
  const [y, m, d] = validUntil.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
};

export const expiryLabel = (validUntil: string | null, today = new Date()): string | null => {
  const n = daysLeft(validUntil, today);
  if (n === null || n > 60) return null;
  if (n < 0) return 'MOU validity over';
  return `Expires within ${n <= 7 ? 7 : n <= 30 ? 30 : 60} days`;
};

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** A live (sent or signed, not past validity) MOU with the same partner and category. */
export const findActiveDuplicate = <T extends RuleRow>(
  rows: T[], name: string, category: string, ignoreIds: (string | null | undefined)[], today = new Date()
): T | undefined =>
  rows.find(r =>
    !ignoreIds.includes(r.id) &&
    (r.status === 'Sent' || r.status === 'Signed') &&
    (daysLeft(r.valid_until, today) ?? 0) >= 0 &&
    norm(r.partner_name) === norm(name) &&
    r.partner_category === category
  );

export const nextVersion = (version: string): string => {
  const m = /^v?(\d+)/i.exec(version.trim());
  return `v${m ? Number(m[1]) + 1 : 2}.0`;
};

/** Returns why an MOU cannot be sent yet, or null. */
export const complianceProblem = (f: Record<string, string>): string | null => {
  if (!/^[1-9]\d*$/.test(f.notice_period_days?.trim() || '')) return 'Enter the termination notice period in days.';
  if (!f.governing_law?.trim() || !f.jurisdiction?.trim()) return 'Enter the governing law and jurisdiction.';
  if (f.estamp_not_required !== 'yes' && !(f.estamp_number?.trim() && f.estamp_file_path)) {
    return 'Add the e-stamp certificate number and file, or mark stamping as not required.';
  }
  return null;
};