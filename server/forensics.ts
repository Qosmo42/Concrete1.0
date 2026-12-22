import crypto from 'crypto';
import type {
  CaseRecord,
  ContradictionItem,
  FinancialTransaction,
  Indicator,
  IndicatorType,
  ThreatIntelRecord,
} from './types';

export const ALLOWED_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.pdf',
  '.txt',
  '.csv',
  '.eml',
  '.json',
  '.wav',
  '.mp3',
]);

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function computeChainedEventHash(previousHash: string, payload: string): string {
  return crypto.createHash('sha256').update(`${previousHash}|${payload}`).digest('hex');
}

export function verifyMagicBytes(ext: string, buffer: Buffer): { valid: boolean; reason?: string } {
  if (buffer.length === 0) {
    return { valid: false, reason: 'Empty file payload rejected.' };
  }
  const head = buffer.subarray(0, 12);
  switch (ext) {
    case '.png':
      if (
        head.length >= 8 &&
        head[0] === 0x89 &&
        head[1] === 0x50 &&
        head[2] === 0x4e &&
        head[3] === 0x47
      ) {
        return { valid: true };
      }
      return { valid: false, reason: 'File signature does not match PNG header.' };
    case '.jpg':
    case '.jpeg':
      if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
        return { valid: true };
      }
      return { valid: false, reason: 'File signature does not match JPEG header.' };
    case '.pdf':
      if (head.subarray(0, 4).toString('ascii') === '%PDF') {
        return { valid: true };
      }
      return { valid: false, reason: 'File signature does not match PDF header.' };
    case '.json': {
      try {
        JSON.parse(buffer.toString('utf8'));
        return { valid: true };
      } catch {
        return { valid: false, reason: 'Invalid JSON syntax.' };
      }
    }
    case '.wav':
      if (head.subarray(0, 4).toString('ascii') === 'RIFF') return { valid: true };
      return { valid: false, reason: 'File signature does not match WAV/RIFF header.' };
    case '.mp3':
      if (
        head.subarray(0, 3).toString('ascii') === 'ID3' ||
        (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)
      ) {
        return { valid: true };
      }
      return { valid: false, reason: 'File signature does not match MP3 frame header.' };
    case '.txt':
    case '.csv':
    case '.eml':
      // Reject obvious executable binaries (MZ / ELF)
      if (head[0] === 0x4d && head[1] === 0x5a) {
        return { valid: false, reason: 'Executable PE header detected inside text file.' };
      }
      if (head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46) {
        return { valid: false, reason: 'Executable ELF header detected inside text file.' };
      }
      return { valid: true };
    default:
      return { valid: false, reason: `Unsupported file extension: ${ext}` };
  }
}

export function defangIndicator(value: string): string {
  return value
    .replace(/^https:\/\//i, 'hxxps://')
    .replace(/^http:\/\//i, 'hxxp://')
    .replace(/\./g, '[.]');
}

export function normalizeDomain(raw: string): string {
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(withProto);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return raw.trim().toLowerCase().replace(/^www\./, '');
  }
}

export function extractIndicatorsFromText(
  text: string,
  caseId: string,
  agencyId: string,
  evidenceId: string,
  method: Indicator['discoveryMethod'] = 'deterministic_parser'
): Indicator[] {
  const seen = new Set<string>();
  const results: Indicator[] = [];
  const now = new Date().toISOString();

  const pushIndicator = (type: IndicatorType, raw: string, normalized: string, location: string) => {
    const key = `${type}:${normalized}`;
    if (seen.has(key) || !normalized) return;
    seen.add(key);
    results.push({
      id: `ind-${crypto.randomUUID().slice(0, 8)}`,
      caseId,
      agencyId,
      evidenceId,
      type,
      rawValue: raw.trim(),
      normalizedValue: normalized.trim(),
      sourceLocation: location,
      discoveryMethod: method,
      confidence: 0.96,
      reviewStatus: 'pending_review',
      createdAt: now,
    });
  };

  // URLs
  const urlMatches = text.match(/https?:\/\/[^\s"'<>)\]]+/gi) ?? [];
  for (const raw of urlMatches) {
    const clean = raw.replace(/[.,;!?]+$/, '');
    pushIndicator('url', clean, clean.toLowerCase(), 'Extracted text');
    const dom = normalizeDomain(clean);
    if (dom && dom.includes('.')) {
      pushIndicator('domain', dom, dom, 'Derived from extracted URL');
    }
  }

  // Emails (exclude UPI-looking known bank handles)
  const upiHandles = new Set(['ybl', 'ibl', 'axl', 'okhdfcbank', 'okicici', 'okaxis', 'oksbi', 'paytm', 'upi', 'fbl']);
  const emailMatches = text.match(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g) ?? [];
  for (const raw of emailMatches) {
    const lower = raw.toLowerCase();
    pushIndicator('email', raw, lower, 'Extracted text');
  }

  // UPI IDs
  const upiMatches = text.match(/\b[a-zA-Z0-9._-]{3,40}@[a-zA-Z]{2,15}\b/g) ?? [];
  for (const raw of upiMatches) {
    const parts = raw.toLowerCase().split('@');
    if (parts.length === 2 && !parts[1].includes('.') && upiHandles.has(parts[1])) {
      pushIndicator('upi', raw, raw.toLowerCase(), 'Extracted text');
    }
  }

  // IPv4 addresses
  const ipMatches = text.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? [];
  for (const raw of ipMatches) {
    const octets = raw.split('.').map(Number);
    if (octets.every((n) => n >= 0 && n <= 255)) {
      pushIndicator('ip', raw, raw, 'Extracted text');
    }
  }

  // Indian-style phone numbers (+91 or 10 digits starting with 6-9)
  const phoneMatches = text.match(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g) ?? [];
  for (const raw of phoneMatches) {
    const digits = raw.replace(/\D/g, '').slice(-10);
    if (digits.length === 10) {
      pushIndicator('phone', raw, `+91-${digits}`, 'Extracted text');
    }
  }

  // UTR references (12-16 alphanumeric tokens prefixed or standalone 12-digit numbers near UTR)
  const utrMatches = text.match(/\b(?:UTR[\s:#-]*)?([A-Z0-9]{10,18})\b/gi) ?? [];
  for (const raw of utrMatches) {
    if (/^UTR/i.test(raw) || /^\d{12}$/.test(raw)) {
      const cleaned = raw.replace(/^UTR[\s:#-]*/i, '').toUpperCase();
      if (cleaned.length >= 10 && /\d{6,}/.test(cleaned)) {
        pushIndicator('utr', raw, cleaned, 'Extracted text');
      }
    }
  }

  return results;
}

export function parseEmlContent(rawText: string): {
  headers: Record<string, string>;
  body: string;
} {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const splitIdx = normalized.indexOf('\n\n');
  const headerBlock = splitIdx >= 0 ? normalized.slice(0, splitIdx) : normalized;
  const body = splitIdx >= 0 ? normalized.slice(splitIdx + 2).trim() : '';

  const headers: Record<string, string> = {};
  let currentKey = '';
  for (const line of headerBlock.split('\n')) {
    if (/^\s+/.test(line) && currentKey) {
      headers[currentKey] += ` ${line.trim()}`;
    } else {
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0) {
        currentKey = line.slice(0, colonIdx).trim();
        headers[currentKey] = line.slice(colonIdx + 1).trim();
      }
    }
  }
  return { headers, body };
}

export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseTransactionsCsv(
  csvText: string,
  caseId: string,
  agencyId: string,
  evidenceId: string,
  columnMap?: Partial<Record<'utr' | 'date' | 'payer' | 'beneficiary' | 'upi' | 'bank' | 'amount' | 'channel', string>>
): { transactions: FinancialTransaction[]; headers: string[]; duplicateCount: number; repeatedBeneficiaries: string[] } {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { transactions: [], headers: [], duplicateCount: 0, repeatedBeneficiaries: [] };
  }

  const headers = parseCsvLine(lines[0]);
  const findCol = (preferred: string | undefined, candidates: string[]): number => {
    if (preferred) {
      const idx = headers.findIndex((h) => h.toLowerCase() === preferred.toLowerCase());
      if (idx >= 0) return idx;
    }
    return headers.findIndex((h) =>
      candidates.some((c) => h.toLowerCase().includes(c))
    );
  };

  const utrIdx = findCol(columnMap?.utr, ['utr', 'ref', 'txn_id', 'transaction_id']);
  const dateIdx = findCol(columnMap?.date, ['date', 'time', 'timestamp']);
  const payerIdx = findCol(columnMap?.payer, ['payer', 'from', 'sender', 'remitter']);
  const benIdx = findCol(columnMap?.beneficiary, ['beneficiary', 'to', 'receiver', 'account']);
  const upiIdx = findCol(columnMap?.upi, ['upi', 'vpa']);
  const bankIdx = findCol(columnMap?.bank, ['bank', 'ifsc']);
  const amtIdx = findCol(columnMap?.amount, ['amount', 'inr', 'value', 'sum']);
  const chIdx = findCol(columnMap?.channel, ['channel', 'mode', 'type']);

  const rawTxns: FinancialTransaction[] = [];
  const utrCounts = new Map<string, number>();
  const benCounts = new Map<string, number>();

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.every((c) => !c)) continue;
    const utr = (utrIdx >= 0 ? cols[utrIdx] : '') || `UTR-AUTO-${i}`;
    const rawAmount = amtIdx >= 0 ? cols[amtIdx] : '0';
    const amount = Number(rawAmount.replace(/[^\d.-]/g, '')) || 0;
    const ben = (benIdx >= 0 ? cols[benIdx] : '') || 'UNKNOWN-ACCT';
    const upi = upiIdx >= 0 ? cols[upiIdx] : undefined;
    const chRaw = (chIdx >= 0 ? cols[chIdx] : 'UPI').toUpperCase();
    const channel: FinancialTransaction['channel'] =
      chRaw === 'UPI' || chRaw === 'IMPS' || chRaw === 'NEFT' || chRaw === 'RTGS' || chRaw === 'CARD'
        ? chRaw
        : 'UNKNOWN';

    utrCounts.set(utr, (utrCounts.get(utr) ?? 0) + 1);
    const benKey = upi || ben;
    benCounts.set(benKey, (benCounts.get(benKey) ?? 0) + 1);

    rawTxns.push({
      id: `txn-${crypto.randomUUID().slice(0, 8)}`,
      caseId,
      agencyId,
      evidenceId,
      utrReference: utr,
      transactionDate: (dateIdx >= 0 ? cols[dateIdx] : '') || new Date().toISOString(),
      originalTimezone: 'IST (UTC+05:30)',
      payerAccount: (payerIdx >= 0 ? cols[payerIdx] : '') || 'REPORTED-VICTIM-ACCT',
      beneficiaryAccount: ben,
      beneficiaryUpi: upi || undefined,
      beneficiaryBank: bankIdx >= 0 ? cols[bankIdx] : undefined,
      amountInr: amount,
      channel,
      status: 'reported_debit',
      isSynthetic: true,
    });
  }

  let duplicateCount = 0;
  const repeatedBeneficiaries: string[] = [];
  for (const [k, v] of benCounts.entries()) {
    if (v > 1) repeatedBeneficiaries.push(k);
  }

  const transactions = rawTxns.map((t) => {
    const isDup = (utrCounts.get(t.utrReference) ?? 0) > 1;
    const isRep = (benCounts.get(t.beneficiaryUpi || t.beneficiaryAccount) ?? 0) > 1;
    if (isDup) duplicateCount++;
    return {
      ...t,
      status: isDup
        ? ('duplicate_suspected' as const)
        : isRep
          ? ('repeated_beneficiary' as const)
          : t.amountInr >= 100000
            ? ('unusual_pattern' as const)
            : ('reported_debit' as const),
    };
  });

  return { transactions, headers, duplicateCount, repeatedBeneficiaries };
}

const SYNTHETIC_SUSPICIOUS_DOMAINS = [
  'secure-kyc-update-demo.test',
  'upi-refund-portal-demo.test',
  'customs-parcel-verify-demo.test',
  'wealth-trade-bonus-demo.test',
  'netbank-otp-reset-demo.test',
  'jobs-task-payout-demo.test',
];

const SYNTHETIC_FLAGGED_IPS = ['198.51.100.44', '203.0.113.77', '192.0.2.91'];

export function evaluateThreatIndicator(
  rawValue: string,
  agencyId: string,
  caseId?: string
): ThreatIntelRecord {
  const trimmed = rawValue.trim();
  const isIp = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(trimmed);
  const isUrl = /^https?:\/\//i.test(trimmed);
  const indicatorType: ThreatIntelRecord['indicatorType'] = isIp ? 'ip' : isUrl ? 'url' : 'domain';
  const normalizedValue = isIp ? trimmed : isUrl ? trimmed.toLowerCase() : normalizeDomain(trimmed);
  const defangedValue = defangIndicator(normalizedValue);
  const host = isIp ? trimmed : normalizeDomain(normalizedValue);

  const matchedPatterns: string[] = [];
  if (SYNTHETIC_SUSPICIOUS_DOMAINS.includes(host)) {
    matchedPatterns.push('Matched synthetic campaign watch-list domain');
  }
  if (SYNTHETIC_FLAGGED_IPS.includes(trimmed)) {
    matchedPatterns.push('Matched synthetic demonstration relay IP');
  }
  if (/kyc|otp|refund|verify|urgent|secure-|bonus|customs|netbank/i.test(normalizedValue)) {
    matchedPatterns.push('Contains high-risk social engineering keyword pattern');
  }
  if (/\.test$|\.example$|\.invalid$/i.test(host)) {
    matchedPatterns.push('RFC 2606 reserved synthetic training domain');
  }
  if (isUrl && /^http:\/\//i.test(trimmed)) {
    matchedPatterns.push('Unencrypted HTTP transport scheme');
  }

  const riskAssessment: ThreatIntelRecord['riskAssessment'] =
    matchedPatterns.length >= 2
      ? 'elevated'
      : matchedPatterns.length === 1
        ? 'suspicious'
        : 'informational';

  return {
    id: `ti-${crypto.randomUUID().slice(0, 8)}`,
    agencyId,
    caseId,
    indicatorType,
    rawValue: trimmed,
    normalizedValue,
    defangedValue,
    riskAssessment,
    providerName: 'SENTRIX Local Synthetic Feed',
    providerStatus: 'local_synthetic_feed',
    matchedPatterns:
      matchedPatterns.length > 0
        ? matchedPatterns
        : ['No matches in local synthetic pattern catalog'],
    limitations:
      'External threat reputation feeds are not connected in this environment. Classification reflects deterministic syntax rules and the local synthetic watch-list only.',
    lookedUpAt: new Date().toISOString(),
    freshness: 'current',
  };
}

export function detectCaseContradictions(
  c: CaseRecord,
  txns: FinancialTransaction[],
  evidenceCount: number
): ContradictionItem[] {
  const items: ContradictionItem[] = [];
  const now = new Date().toISOString();

  // Amount mismatch between complaint reported loss and CSV sum
  const txnSum = txns.reduce((acc, t) => acc + t.amountInr, 0);
  if (txns.length > 0 && Math.abs(txnSum - c.reportedLossInr) > 500) {
    items.push({
      id: `con-${crypto.randomUUID().slice(0, 8)}`,
      caseId: c.id,
      agencyId: c.agencyId,
      type: 'amount_discrepancy',
      severity: 'high',
      title: 'Reported loss differs from uploaded transaction sum',
      description: `Complaint specifies INR ${c.reportedLossInr.toLocaleString('en-IN')}, while supplied CSV ledger totals INR ${txnSum.toLocaleString('en-IN')} (variance: INR ${Math.abs(txnSum - c.reportedLossInr).toLocaleString('en-IN')}).`,
      evidenceIds: [...new Set(txns.map((t) => t.evidenceId))],
      verificationQuestion: 'Are additional bank statements or reversed transactions missing from the uploaded ledger?',
      status: 'open',
      detectedBy: 'deterministic_engine',
      createdAt: now,
    });
  }

  // Duplicate UTR check
  const seenUtr = new Map<string, number>();
  for (const t of txns) seenUtr.set(t.utrReference, (seenUtr.get(t.utrReference) ?? 0) + 1);
  const dupUtrs = [...seenUtr.entries()].filter(([, cnt]) => cnt > 1);
  if (dupUtrs.length > 0) {
    items.push({
      id: `con-${crypto.randomUUID().slice(0, 8)}`,
      caseId: c.id,
      agencyId: c.agencyId,
      type: 'identifier_conflict',
      severity: 'medium',
      title: 'Duplicate UTR transaction references detected',
      description: `Repeated UTR reference(s) found inside supplied CSV records: ${dupUtrs.map(([u, cnt]) => `${u} (${cnt}x)`).join(', ')}.`,
      evidenceIds: [...new Set(txns.map((t) => t.evidenceId))],
      verificationQuestion: 'Confirm whether duplicate rows represent export overlap or distinct retry attempts.',
      status: 'open',
      detectedBy: 'deterministic_engine',
      createdAt: now,
    });
  }

  // Missing evidence check
  if (evidenceCount < 2) {
    items.push({
      id: `con-${crypto.randomUUID().slice(0, 8)}`,
      caseId: c.id,
      agencyId: c.agencyId,
      type: 'evidence_gap',
      severity: 'medium',
      title: 'Primary corroborating records not yet attached',
      description: `Only ${evidenceCount} evidence artifact(s) are preserved for this case. Complaint triage recommends attaching original communication headers and financial receipts.`,
      evidenceIds: [],
      verificationQuestion: 'Can the complainant supply original EML headers, SMS screenshots, or a signed statement CSV?',
      status: 'open',
      detectedBy: 'deterministic_engine',
      createdAt: now,
    });
  }

  return items;
}

export function computeTextSimilarity(a: string, b: string): number {
  const stopWords = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'was', 'were', 'have', 'has', 'had', 'after', 'into', 'they', 'their', 'about', 'asked', 'told', 'synthetic']);
  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3 && !stopWords.has(w))
    );
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 100) / 100;
}
