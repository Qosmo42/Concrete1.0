import type { JdSummary } from './types.ts';

const BOILERPLATE_PREFIX_RX = /^(?:req(?:uisition)?\s*(?:id|#)?[:\s-]*[a-z0-9-]+|job\s*id[:\s-]*[a-z0-9-]+|[a-z]{2,5}\d{3,}[a-z0-9]*|about\s+(?:the\s+)?(?:team|company|role|us)|role\s+overview|overview|introduction|description)\s*$/i;

const RESP_HEADER_RX = /^(?:what\s+you(?:'ll|\s+will)\s+do|responsibilities|key\s+responsibilities|your\s+impact|in\s+this\s+role|the\s+role|what\s+you\s+will\s+be\s+doing)\b/i;
const REQ_HEADER_RX = /^(?:requirements|qualifications|what\s+we(?:'re|\s+are)\s+looking\s+for|who\s+you\s+are|must\s+have|required\s+skills|minimum\s+qualifications|system\s+requirements|you\s+have|skills\s+&\s+experience)\b/i;

function cleanSentence(line: string): string {
  return line
    .replace(/^[•\-\*–—]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeJdText(raw: string): string {
  return raw
    .replace(/\r/g, '\n')
    // Fix orphan bullet characters on their own line: "•\nCareer growth" -> "• Career growth"
    .replace(/([•\-\*])\s*\n+\s*/g, '• ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildJdSummary(
  title: string,
  company: string,
  rawDescription: string,
  skills: string[]
): { cleanedDescription: string; jdSummary: JdSummary } {
  const cleanedDescription = normalizeJdText(rawDescription);
  const rawLines = cleanedDescription
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !BOILERPLATE_PREFIX_RX.test(l) && !/^https?:\/\/\S+$/i.test(l));

  const responsibilities: string[] = [];
  const requirements: string[] = [];
  const proseCandidates: string[] = [];

  let section: 'intro' | 'resp' | 'req' = 'intro';

  for (const line of rawLines) {
    if (RESP_HEADER_RX.test(line) && line.length < 70) {
      section = 'resp';
      continue;
    }
    if (REQ_HEADER_RX.test(line) && line.length < 70) {
      section = 'req';
      continue;
    }

    const isBullet = /^[•\-\*]/.test(line);
    const cleaned = cleanSentence(line);
    if (cleaned.length < 18) continue;
    // Skip legal EEO / cookie boilerplate
    if (/\b(equal opportunity employer|without regard to race|reasonable accommodation|veteran status)\b/i.test(cleaned)) {
      continue;
    }

    if (section === 'resp' && responsibilities.length < 5) {
      responsibilities.push(cleaned);
    } else if (section === 'req' && requirements.length < 5) {
      requirements.push(cleaned);
    } else if (isBullet) {
      if (/\b(experience|degree|years?|proficien|knowledge|familiar|strong|ability|skills?|must\s+have|bachelor|master)\b/i.test(cleaned)) {
        if (requirements.length < 5) requirements.push(cleaned);
      } else if (responsibilities.length < 5) {
        responsibilities.push(cleaned);
      }
    } else {
      proseCandidates.push(cleaned);
    }
  }

  // Build crisp 1-2 sentence overview
  const meaningfulSentences = proseCandidates
    .join(' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 30 && !/^headquarters:/i.test(s));

  let overview = meaningfulSentences.slice(0, 2).join(' ');
  if (!overview || overview.length < 35) {
    const skillText = skills.length > 0 ? ` Core skills include ${skills.slice(0, 5).join(', ')}.` : '';
    overview = `${title} opportunity at ${company}.${skillText}`;
  } else if (overview.length > 260) {
    overview = `${overview.slice(0, 255).replace(/\s+\S*$/, '')}…`;
  }

  // Backfill responsibilities or requirements from sentences if JD lacked explicit section headers
  if (responsibilities.length === 0) {
    for (const s of meaningfulSentences.slice(2, 6)) {
      if (s.length >= 25 && responsibilities.length < 4) {
        responsibilities.push(s);
      }
    }
  }
  if (requirements.length === 0 && skills.length > 0) {
    requirements.push(`Proficiency in ${skills.slice(0, 6).join(', ')}.`);
  }

  return {
    cleanedDescription,
    jdSummary: {
      overview,
      responsibilities: responsibilities.slice(0, 5),
      requirements: requirements.slice(0, 5),
    },
  };
}
