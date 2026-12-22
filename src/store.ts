import type {
  AppDataState,
  ClassLevel,
  DiniyiatClass,
  GroupInfo,
  NoticeItem,
  QiratManqabatEntry,
  RecitationCategory,
  StudentRegistration,
  StudentResult,
  SubjectMark,
} from './types';

export const STORAGE_KEY = 'fatmiyah_girl_scout_data_v1';

export const DEFAULT_GOOGLE_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSdSJ_B0bnnG34GqHdSCaxJqBsGFhcKHrZjdcvhk5JLhLesaAg/viewform';

export const STUDENT_PROGRAM_OPTIONS = [
  'Diniyiat Classes',
  'Qirat',
  'Manqabat',
  'Naat / Hamd',
  'Girl Scout Activities',
] as const;

export const EMPTY_GROUP_INFO: GroupInfo = {
  registrationNumber: '',
  meetingLocation: '',
  coordinatorName: '',
  contactPhone: '',
  contactEmail: '',
  meetingSchedule: '',
};

export const EMPTY_DATA_STATE: AppDataState = {
  classes: [],
  recitations: [],
  results: [],
  notices: [],
  registrations: [],
  googleFormUrl: DEFAULT_GOOGLE_FORM_URL,
  groupInfo: EMPTY_GROUP_INFO,
};

export const CLASS_LEVELS: ClassLevel[] = ['Beginner', 'Intermediate', 'Senior', 'Open'];

export const RECITATION_CATEGORIES: RecitationCategory[] = [
  'Qirat',
  'Manqabat',
  'Naat',
  'Hamd',
  'Other',
];

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isSafeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function computeResultSummary(subjects: SubjectMark[]): {
  obtainedTotal: number;
  maxTotal: number;
  percentage: number;
  grade: string;
} {
  let obtainedTotal = 0;
  let maxTotal = 0;
  for (const s of subjects) {
    const o = Number.isFinite(s.obtained) ? Math.max(0, s.obtained) : 0;
    const t = Number.isFinite(s.total) ? Math.max(0, s.total) : 0;
    obtainedTotal += o;
    maxTotal += t;
  }
  const percentage = maxTotal > 0 ? Math.round((obtainedTotal / maxTotal) * 1000) / 10 : 0;
  let grade = '—';
  if (maxTotal > 0) {
    if (percentage >= 90) grade = 'A+ (Distinction)';
    else if (percentage >= 80) grade = 'A (First Division)';
    else if (percentage >= 70) grade = 'B (Second Division)';
    else if (percentage >= 60) grade = 'C (Pass)';
    else if (percentage >= 50) grade = 'D (Pass)';
    else grade = 'Needs Improvement';
  }
  return { obtainedTotal, maxTotal, percentage, grade };
}

export function formatTimeDisplay(time24: string): string {
  if (!time24) return '';
  const parts = time24.split(':');
  if (parts.length !== 2) return time24;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return time24;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatDateDisplay(isoDate: string): string {
  if (!isoDate) return '';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function asString(value: unknown, maxLen = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function asFiniteNonNeg(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100) / 100;
}

function sanitizeClasses(raw: unknown): DiniyiatClass[] {
  if (!Array.isArray(raw)) return [];
  const validLevels = new Set<string>(CLASS_LEVELS);
  const out: DiniyiatClass[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const title = asString(rec.title, 140);
    if (!title) continue;
    const lvl = asString(rec.level, 30);
    out.push({
      id: asString(rec.id, 80) || createId(),
      title,
      level: (validLevels.has(lvl) ? lvl : 'Open') as ClassLevel,
      days: asString(rec.days, 120),
      startTime: asString(rec.startTime, 10),
      endTime: asString(rec.endTime, 10),
      instructor: asString(rec.instructor, 120),
      venue: asString(rec.venue, 160),
      notes: asString(rec.notes, 800),
      createdAt: asString(rec.createdAt, 40) || new Date().toISOString(),
    });
  }
  return out;
}

function sanitizeRecitations(raw: unknown): QiratManqabatEntry[] {
  if (!Array.isArray(raw)) return [];
  const validCats = new Set<string>(RECITATION_CATEGORIES);
  const out: QiratManqabatEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const title = asString(rec.title, 160);
    if (!title) continue;
    const cat = asString(rec.category, 30);
    const mediaUrlRaw = asString(rec.mediaUrl, 500);
    out.push({
      id: asString(rec.id, 80) || createId(),
      title,
      category: (validCats.has(cat) ? cat : 'Qirat') as RecitationCategory,
      reciter: asString(rec.reciter, 140),
      eventName: asString(rec.eventName, 160),
      date: asString(rec.date, 20),
      mentor: asString(rec.mentor, 120),
      mediaUrl: isSafeUrl(mediaUrlRaw) ? mediaUrlRaw : '',
      notes: asString(rec.notes, 800),
      createdAt: asString(rec.createdAt, 40) || new Date().toISOString(),
    });
  }
  return out;
}

function sanitizeResults(raw: unknown): StudentResult[] {
  if (!Array.isArray(raw)) return [];
  const out: StudentResult[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rollNo = asString(rec.rollNo, 60);
    const studentName = asString(rec.studentName, 140);
    if (!rollNo || !studentName) continue;
    const rawSubjects = Array.isArray(rec.subjects) ? rec.subjects : [];
    const subjects: SubjectMark[] = [];
    for (const s of rawSubjects) {
      if (!s || typeof s !== 'object') continue;
      const sr = s as Record<string, unknown>;
      const subject = asString(sr.subject, 120);
      if (!subject) continue;
      subjects.push({
        id: asString(sr.id, 80) || createId(),
        subject,
        obtained: asFiniteNonNeg(sr.obtained),
        total: asFiniteNonNeg(sr.total),
      });
    }
    const statusRaw = asString(rec.status, 20);
    out.push({
      id: asString(rec.id, 80) || createId(),
      rollNo,
      studentName,
      fatherOrGuardianName: asString(rec.fatherOrGuardianName, 140),
      groupClass: asString(rec.groupClass, 100),
      term: asString(rec.term, 100),
      examDate: asString(rec.examDate, 20),
      subjects,
      remarks: asString(rec.remarks, 600),
      status: statusRaw === 'Draft' ? 'Draft' : 'Published',
      createdAt: asString(rec.createdAt, 40) || new Date().toISOString(),
    });
  }
  return out;
}

function sanitizeNotices(raw: unknown): NoticeItem[] {
  if (!Array.isArray(raw)) return [];
  const out: NoticeItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const title = asString(rec.title, 160);
    if (!title) continue;
    out.push({
      id: asString(rec.id, 80) || createId(),
      title,
      date: asString(rec.date, 20),
      body: asString(rec.body, 1000),
      createdAt: asString(rec.createdAt, 40) || new Date().toISOString(),
    });
  }
  return out;
}

function sanitizeGroupInfo(raw: unknown): GroupInfo {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_GROUP_INFO };
  const rec = raw as Record<string, unknown>;
  return {
    registrationNumber: asString(rec.registrationNumber, 100),
    meetingLocation: asString(rec.meetingLocation, 240),
    coordinatorName: asString(rec.coordinatorName, 140),
    contactPhone: asString(rec.contactPhone, 60),
    contactEmail: asString(rec.contactEmail, 140),
    meetingSchedule: asString(rec.meetingSchedule, 180),
  };
}

function sanitizeRegistrations(raw: unknown): StudentRegistration[] {
  if (!Array.isArray(raw)) return [];
  const validLevels = new Set<string>(CLASS_LEVELS);
  const out: StudentRegistration[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const studentName = asString(rec.studentName, 140);
    const fatherOrGuardianName = asString(rec.fatherOrGuardianName, 140);
    const contactPhone = asString(rec.contactPhone, 60);
    if (!studentName || !fatherOrGuardianName || !contactPhone) continue;
    const lvl = asString(rec.level, 30);
    const programs = Array.isArray(rec.programs)
      ? rec.programs
          .map((p) => asString(p, 80))
          .filter((p) => p.length > 0)
          .slice(0, 10)
      : [];
    out.push({
      id: asString(rec.id, 80) || createId(),
      studentName,
      fatherOrGuardianName,
      dateOfBirth: asString(rec.dateOfBirth, 20),
      level: (validLevels.has(lvl) ? lvl : 'Open') as ClassLevel,
      programs,
      rollNo: asString(rec.rollNo, 60),
      contactPhone,
      email: asString(rec.email, 140),
      address: asString(rec.address, 300),
      school: asString(rec.school, 160),
      emergencyContact: asString(rec.emergencyContact, 120),
      notes: asString(rec.notes, 800),
      submittedAt: asString(rec.submittedAt, 40) || new Date().toISOString(),
    });
  }
  return out;
}

export function getEmbeddableGoogleFormUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || !isSafeUrl(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.endsWith('docs.google.com') && parsed.pathname.includes('/forms/')) {
      parsed.searchParams.set('embedded', 'true');
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export function parseBackupData(raw: unknown): AppDataState {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Backup file does not contain valid records.');
  }
  const obj = raw as Record<string, unknown>;
  const rawFormUrl = asString(obj.googleFormUrl, 600);
  const googleFormUrl =
    rawFormUrl && isSafeUrl(rawFormUrl) ? rawFormUrl : DEFAULT_GOOGLE_FORM_URL;
  return {
    classes: sanitizeClasses(obj.classes),
    recitations: sanitizeRecitations(obj.recitations),
    results: sanitizeResults(obj.results),
    notices: sanitizeNotices(obj.notices),
    registrations: sanitizeRegistrations(obj.registrations),
    googleFormUrl,
    groupInfo: sanitizeGroupInfo(obj.groupInfo),
  };
}

export function loadAppData(): AppDataState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY_DATA_STATE, groupInfo: { ...EMPTY_GROUP_INFO } };
    const parsed = JSON.parse(raw) as unknown;
    return parseBackupData(parsed);
  } catch {
    return { ...EMPTY_DATA_STATE, groupInfo: { ...EMPTY_GROUP_INFO } };
  }
}

export function saveAppData(state: AppDataState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or unavailable
  }
}

export function exportResultsCsv(results: StudentResult[]): void {
  const headers = [
    'Roll No',
    'Student Name',
    'Father / Guardian',
    'Group / Class',
    'Term',
    'Exam Date',
    'Obtained Marks',
    'Total Marks',
    'Percentage',
    'Grade',
    'Status',
    'Remarks',
  ];

  const escapeCell = (value: string | number): string => {
    const str = String(value);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = results.map((r) => {
    const summary = computeResultSummary(r.subjects);
    return [
      r.rollNo,
      r.studentName,
      r.fatherOrGuardianName,
      r.groupClass,
      r.term,
      r.examDate,
      summary.obtainedTotal,
      summary.maxTotal,
      `${summary.percentage.toFixed(1)}%`,
      summary.grade,
      r.status,
      r.remarks,
    ]
      .map(escapeCell)
      .join(',');
  });

  const csv = [headers.map(escapeCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fatmiyah-girl-scout-results-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportRegistrationsCsv(registrations: StudentRegistration[]): void {
  const headers = [
    'Submitted At',
    'Student Name',
    'Father / Guardian',
    'Date of Birth',
    'Level / Group',
    'Programs',
    'Roll No',
    'Contact Phone',
    'Email',
    'School / Institution',
    'Address',
    'Emergency Contact',
    'Notes',
  ];

  const escapeCell = (value: string | number): string => {
    const str = String(value);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = registrations.map((r) =>
    [
      r.submittedAt.slice(0, 10),
      r.studentName,
      r.fatherOrGuardianName,
      r.dateOfBirth,
      r.level,
      r.programs.join('; '),
      r.rollNo,
      r.contactPhone,
      r.email,
      r.school,
      r.address,
      r.emergencyContact,
      r.notes,
    ]
      .map(escapeCell)
      .join(',')
  );

  const csv = [headers.map(escapeCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fatmiyah-girl-scout-students-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportJsonBackup(state: AppDataState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fatmiyah-girl-scout-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
