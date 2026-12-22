import { classifyDepartment, extractSkillsFromText } from './departments.ts';
import type { JobPosting, ResumeProfile } from './types.ts';

const STOPWORDS = new Set([
  'with', 'from', 'that', 'this', 'have', 'will', 'your', 'about', 'into', 'over', 'such', 'been',
  'more', 'than', 'also', 'work', 'working', 'team', 'teams', 'using', 'experience', 'years',
  'year', 'role', 'responsibilities', 'requirements', 'skills', 'summary', 'education', 'project',
  'projects', 'company', 'india', 'indian', 'strong', 'good', 'ability', 'build', 'built',
  'develop', 'developed', 'manage', 'managed', 'including', 'across', 'through', 'their', 'they',
  'other', 'both', 'each', 'only', 'well', 'very', 'resume', 'curriculum', 'vitae', 'email',
  'phone', 'mobile', 'linkedin', 'github', 'present', 'current',
]);

const ROLE_TITLE_PATTERNS: Array<{ rx: RegExp; label: string }> = [
  { rx: /\b(?:senior|staff|lead|principal|junior)?\s*full[\s-]?stack\s+(?:engineer|developer)\b/i, label: 'Full Stack Engineer' },
  { rx: /\b(?:senior|staff|lead|principal|junior)?\s*front[\s-]?end\s+(?:engineer|developer)\b/i, label: 'Frontend Engineer' },
  { rx: /\b(?:senior|staff|lead|principal|junior)?\s*back[\s-]?end\s+(?:engineer|developer)\b/i, label: 'Backend Engineer' },
  { rx: /\b(?:senior|staff|lead|principal|junior)?\s*software\s+(?:engineer|developer)\b|\bsde[\s-]?(?:1|2|3|i|ii|iii)?\b/i, label: 'Software Engineer' },
  { rx: /\b(?:devops|cloud|site reliability|sre|platform)\s+engineer\b/i, label: 'Cloud / DevOps Engineer' },
  { rx: /\b(?:android|ios|mobile)\s+(?:engineer|developer)\b/i, label: 'Mobile Engineer' },
  { rx: /\b(?:qa|sdet|automation|test)\s+(?:engineer|lead|analyst)\b/i, label: 'QA / SDET Engineer' },
  { rx: /\b(?:data\s+scientist|ml\s+engineer|machine\s+learning\s+engineer|ai\s+engineer)\b/i, label: 'Data Scientist / ML Engineer' },
  { rx: /\b(?:data\s+engineer|analytics\s+engineer)\b/i, label: 'Data Engineer' },
  { rx: /\b(?:data\s+analyst|business\s+(?:intelligence\s+)?analyst|bi\s+analyst)\b/i, label: 'Data / Business Analyst' },
  { rx: /\b(?:senior|associate|group)?\s*product\s+manager\b/i, label: 'Product Manager' },
  { rx: /\b(?:product|ui\/ux|ux|ui)\s+designer\b/i, label: 'Product / UX Designer' },
  { rx: /\b(?:performance|digital|growth)\s+marketing\b|\bseo\s+(?:strategist|specialist|manager)\b/i, label: 'Marketing & Growth' },
  { rx: /\b(?:account\s+executive|business\s+development|sales\s+lead|bdr|sdr)\b/i, label: 'Sales / Business Development' },
  { rx: /\b(?:chartered\s+accountant|fp&a|financial\s+analyst|finance\s+manager)\b/i, label: 'Finance / FP&A' },
  { rx: /\b(?:talent\s+acquisition|recruiter|hrbp|human\s+resources|people\s+partner)\b/i, label: 'HR / Talent Acquisition' },
  { rx: /\b(?:customer\s+success|technical\s+support|support\s+engineer)\b/i, label: 'Customer Success' },
];

function tokenize(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w) && !/^\d+$/.test(w));

  return Array.from(new Set(words)).slice(0, 140);
}

export function analyzeResumeText(rawText: string, fileName?: string): ResumeProfile {
  const cleanText = rawText.replace(/\r/g, '\n').replace(/[ \t]+/g, ' ').trim();
  const skills = extractSkillsFromText(cleanText);

  const extractedTitles: string[] = [];
  for (const pat of ROLE_TITLE_PATTERNS) {
    if (pat.rx.test(cleanText)) {
      extractedTitles.push(pat.label);
    }
  }

  if (extractedTitles.length === 0) {
    const lines = cleanText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length >= 4 && l.length <= 64);
    if (lines[1]) extractedTitles.push(lines[1]);
  }

  let experienceYears: number | undefined;
  const expMatch = cleanText.match(/(\d{1,2})\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp)/i);
  if (expMatch) {
    experienceYears = Math.min(40, Number(expMatch[1]));
  }

  const suggestedDepartment = classifyDepartment(
    extractedTitles.slice(0, 3).join(' '),
    cleanText.slice(0, 2000)
  );

  const tokens = tokenize(cleanText);
  const summaryParts = [
    extractedTitles.slice(0, 2).join(' · ') || 'General Profile',
    skills.slice(0, 6).join(', '),
  ].filter(Boolean);

  return {
    fileName,
    extractedTitles: extractedTitles.slice(0, 4),
    skills,
    suggestedDepartment,
    experienceYears,
    summaryText: summaryParts.join(' — '),
    tokens,
  };
}

const TITLE_SYNONYMS: Array<[RegExp, string[]]> = [
  [/full[\s-]?stack/i, ['frontend', 'backend', 'react', 'node', 'software engineer']],
  [/frontend|front[\s-]?end/i, ['react', 'typescript', 'next.js', 'ui', 'javascript']],
  [/backend|back[\s-]?end/i, ['api', 'microservices', 'node', 'java', 'python', 'go', 'distributed']],
  [/data\s+scientist|ml|machine\s+learning|ai/i, ['data', 'python', 'pytorch', 'llm', 'analytics']],
  [/data\s+analyst|business\s+intelligence/i, ['sql', 'power bi', 'tableau', 'analytics', 'excel']],
  [/product\s+manager/i, ['product', 'roadmap', 'prd', 'strategy']],
  [/product\s+designer|ux|ui/i, ['figma', 'design system', 'ux', 'wireframing']],
];

export function scoreJobAgainstResume(
  job: JobPosting,
  resume: ResumeProfile
): { matchScore: number; matchedSkills: string[]; matchedTitleReason?: string } {
  const resumeSkillSet = new Set(resume.skills.map((s) => s.toLowerCase()));
  const jobSkills = job.skills.length > 0 ? job.skills : extractSkillsFromText(`${job.title}\n${job.description}`);
  const matchedSkills = jobSkills.filter((s) => resumeSkillSet.has(s.toLowerCase()));

  const denomSkills = Math.max(1, Math.min(jobSkills.length || 4, 8));
  const skillRatio = Math.min(1, matchedSkills.length / denomSkills);
  const skillPoints = skillRatio * 50;

  const jobTitleLower = job.title.toLowerCase();
  const resumeTitleTokens = new Set(
    resume.extractedTitles
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !new Set(['senior', 'lead', 'staff', 'junior', 'engineer', 'manager']).has(t))
  );

  let titlePoints = 0;
  let matchedTitleReason: string | undefined;

  for (const title of resume.extractedTitles) {
    const clean = title.toLowerCase();
    if (jobTitleLower.includes(clean) || clean.includes(jobTitleLower)) {
      titlePoints = 30;
      matchedTitleReason = `Direct title match: ${title}`;
      break;
    }
  }

  if (titlePoints === 0 && resumeTitleTokens.size > 0) {
    const jobWords = jobTitleLower.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    const titleHits = jobWords.filter((w) => resumeTitleTokens.has(w));
    if (titleHits.length > 0) {
      titlePoints = Math.min(26, titleHits.length * 13);
      matchedTitleReason = `Similar role family (${titleHits.join(', ')})`;
    }
  }

  if (titlePoints === 0) {
    const resumeTitlesJoined = resume.extractedTitles.join(' ');
    for (const [rx, hints] of TITLE_SYNONYMS) {
      if (rx.test(resumeTitlesJoined) && hints.some((h) => jobTitleLower.includes(h))) {
        titlePoints = 18;
        matchedTitleReason = 'Adjacent role title & stack';
        break;
      }
    }
  }

  const jdTextLower = `${job.title} ${job.description}`.toLowerCase();
  let tokenHits = 0;
  for (const tok of resume.tokens.slice(0, 80)) {
    if (jdTextLower.includes(tok)) {
      tokenHits += 1;
    }
  }
  const tokenPoints = Math.min(20, (tokenHits / 14) * 20);
  const deptBonus = job.department === resume.suggestedDepartment ? 8 : 0;
  const rawScore = Math.round(Math.min(99, skillPoints + titlePoints + tokenPoints + deptBonus));

  return {
    matchScore: rawScore,
    matchedSkills,
    matchedTitleReason,
  };
}
