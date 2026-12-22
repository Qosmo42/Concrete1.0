import { checkUrlStructure } from './linkScanner.ts';
import type { AuthenticityReport, JobPlatform } from './types.ts';

const TRUSTED_PLATFORMS_AND_ATS = [
  'linkedin.com',
  'naukri.com',
  'glassdoor.com',
  'glassdoor.co.in',
  'indeed.com',
  'in.indeed.com',
  'greenhouse.io',
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'lever.co',
  'jobs.lever.co',
  'ashbyhq.com',
  'jobs.ashbyhq.com',
  'myworkdayjobs.com',
  'smartrecruiters.com',
  'jobs.smartrecruiters.com',
  'adzuna.in',
  'adzuna.com',
];

const SCAM_PATTERNS: Array<{ rx: RegExp; reason: string }> = [
  {
    rx: /\b(registration fee|security deposit|refundable deposit|training fee|kit fee|processing fee|pay\s+(?:rs|inr|₹|\$)?\s*\d+\s*(?:to apply|before joining|for id card|for laptop))\b/i,
    reason: 'Requests upfront registration, deposit, or training fee',
  },
  {
    rx: /\b(whatsapp\s+only|dm\s+(?:me\s+)?on\s+whatsapp|send\s+(?:your\s+)?(?:resume|cv)\s+on\s+whatsapp|contact\s+on\s+telegram|telegram\s+@|join\s+telegram\s+channel)\b/i,
    reason: 'Redirects candidates to unverified WhatsApp/Telegram channels',
  },
  {
    rx: /\b(earn\s+(?:rs|inr|₹)?\s*\d{3,5}\s*(?:daily|per\s+day|weekly)|daily\s+payout\s+guaranteed|copy[\s-]+paste\s+job|part[\s-]+time\s+typing\s+job|no\s+interview\s+direct\s+joining|work\s+1\s+hour\s+earn|unlimited\s+income)\b/i,
    reason: 'Matches unrealistic daily payout / clickbait scheme signals',
  },
  {
    rx: /\b(send\s+resume\s+to\s+[a-z0-9._%+-]+@(?:gmail|yahoo|hotmail|outlook|rediffmail)\.com)\b/i,
    reason: 'Asks to send applications to an unverified personal webmail address',
  },
];

const PLACEHOLDER_COMPANY_RX = /^(confidential|anonymous|unknown|n\/a|none|urgent hiring|direct hiring|client)$/i;

export function verifyJobAuthenticity(input: {
  title: string;
  company: string;
  description: string;
  applyUrl: string;
  platform: JobPlatform;
  companyDomain?: string;
}): AuthenticityReport {
  const rejectionReasons: string[] = [];
  const badges: string[] = [];
  let score = 70;

  const cleanTitle = (input.title || '').trim();
  const cleanCompany = (input.company || '').trim();
  const cleanDesc = (input.description || '').trim();
  const combinedText = `${cleanTitle}\n${cleanDesc}`;

  if (!cleanCompany || cleanCompany.length < 2 || PLACEHOLDER_COMPANY_RX.test(cleanCompany)) {
    rejectionReasons.push('Missing or anonymized employer identity');
    score -= 30;
  } else {
    score += 6;
  }

  if (cleanDesc.length < 80) {
    rejectionReasons.push('Job description too sparse or missing real role details');
    score -= 25;
  } else if (cleanDesc.length >= 250) {
    badges.push('Complete JD');
    score += 8;
  }

  const urlCheck = checkUrlStructure(input.applyUrl);
  if (!urlCheck.ok || !urlCheck.parsed) {
    rejectionReasons.push(urlCheck.reason || 'Invalid apply link');
    score -= 40;
  } else {
    score += 4;
    const host = urlCheck.parsed.hostname.toLowerCase();
    if (TRUSTED_PLATFORMS_AND_ATS.some((d) => host === d || host.endsWith(`.${d}`))) {
      badges.push(input.platform === 'Direct ATS' ? 'Direct Career Link' : `Verified ${input.platform} Post`);
      score += 12;
    } else if (input.companyDomain && (host === input.companyDomain || host.endsWith(`.${input.companyDomain}`))) {
      badges.push('Official Employer Domain');
      score += 12;
    } else {
      badges.push('HTTPS Direct Link');
      score += 4;
    }
  }

  let scamHits = 0;
  for (const rule of SCAM_PATTERNS) {
    if (rule.rx.test(combinedText)) {
      rejectionReasons.push(rule.reason);
      scamHits += 1;
      score -= 35;
    }
  }
  if (scamHits === 0) {
    badges.push('Zero Fee Signals');
  }

  if (cleanTitle.length > 10 && cleanTitle === cleanTitle.toUpperCase() && /[A-Z]{6,}/.test(cleanTitle)) {
    score -= 10;
  }

  const clampedScore = Math.max(0, Math.min(100, score));
  const verified = rejectionReasons.length === 0 && clampedScore >= 72;

  return {
    score: clampedScore,
    verified,
    linkVerified: urlCheck.ok && urlCheck.isDirectPost,
    badges: badges.slice(0, 3),
    rejectionReasons,
  };
}
