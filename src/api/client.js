const rawApiUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000';
export const API_BASE = rawApiUrl.replace(/\/+$/, '');
export const WS_BASE = API_BASE.replace(/^http/i, 'ws');
export const AUTH_TOKEN_KEY = 'pec_saarthi_auth_token';

export function getAuthToken() {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (token) window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    else window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // Ignore storage restriction
  }
}

export function clearAuthToken() {
  setAuthToken('');
}

async function requestJson(path, options = {}, timeoutMs = 25000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errBody = await res.json();
        if (errBody?.detail) detail = errBody.detail;
      } catch {
        // Keep status message
      }
      throw new Error(detail);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function checkHealth() {
  return requestJson('/api/health', { method: 'GET' }, 3500);
}

export function fetchDocuments(subjectCode = '') {
  const qs = subjectCode ? `?subject_code=${encodeURIComponent(subjectCode)}` : '';
  return requestJson(`/api/documents${qs}`, { method: 'GET' }, 6000);
}

export function uploadDocument(file, subjectCode = 'PH-101') {
  const form = new FormData();
  form.append('file', file);
  form.append('subject_code', subjectCode);
  return requestJson('/api/documents/upload', { method: 'POST', body: form }, 30000);
}

export function toggleDocument(docId) {
  return requestJson(`/api/documents/${encodeURIComponent(docId)}/toggle`, {
    method: 'PATCH',
  }, 6000);
}

export function deleteDocument(docId) {
  return requestJson(`/api/documents/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  }, 6000);
}

export function fetchRooms() {
  return requestJson('/api/rooms', { method: 'GET' }, 6000);
}

export function createRoom({ code, name, subjectCode }) {
  return requestJson('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, name, subjectCode }),
  }, 6000);
}

export function aiExplain({
  subjectCode,
  topic = '',
  query,
  imageFile = null,
  history = [],
  studentYear = '1st Year',
  studentBranch = 'CSE',
  enrolledSubjects = [],
}) {
  const form = new FormData();
  form.append('subject_code', subjectCode || 'PH-101');
  form.append('topic', topic || '');
  form.append('query', query || topic || 'Explain this topic');
  form.append('history', JSON.stringify(Array.isArray(history) ? history.slice(-12) : []));
  form.append('student_year', studentYear || '1st Year');
  form.append('student_branch', studentBranch || 'CSE');
  form.append(
    'enrolled_subjects',
    JSON.stringify(Array.isArray(enrolledSubjects) ? enrolledSubjects : [])
  );
  if (imageFile) {
    form.append('image', imageFile);
  }
  return requestJson('/api/ai/explain', { method: 'POST', body: form }, 35000);
}

export function aiQuiz({
  subjectCode,
  topic = '',
  count = 5,
  studentYear = '1st Year',
  studentBranch = 'CSE',
}) {
  return requestJson('/api/ai/quiz', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subject_code: subjectCode,
      topic,
      count,
      student_year: studentYear || '1st Year',
      student_branch: studentBranch || 'CSE',
    }),
  }, 35000);
}

export function aiFlashcards({
  subjectCode,
  topic = '',
  count = 5,
  studentYear = '1st Year',
  studentBranch = 'CSE',
}) {
  return requestJson('/api/ai/flashcards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subject_code: subjectCode,
      topic,
      count,
      student_year: studentYear || '1st Year',
      student_branch: studentBranch || 'CSE',
    }),
  }, 35000);
}

export function aiCheatSheet({
  subjectCode,
  topic = '',
  studentYear = '1st Year',
  studentBranch = 'CSE',
}) {
  return requestJson('/api/ai/cheatsheet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subject_code: subjectCode,
      topic,
      student_year: studentYear || '1st Year',
      student_branch: studentBranch || 'CSE',
    }),
  }, 35000);
}

export function aiSolveBoard({
  subjectCode,
  roomName,
  imageDataUrl,
  question = '',
  studentYear = '1st Year',
  studentBranch = 'CSE',
}) {
  return requestJson('/api/ai/solve-board', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subject_code: subjectCode,
      room_name: roomName,
      image_data_url: imageDataUrl,
      question,
      student_year: studentYear || '1st Year',
      student_branch: studentBranch || 'CSE',
    }),
  }, 35000);
}

export function aiRoomSummary({ roomCode, subjectCode, file = null }) {
  const form = new FormData();
  form.append('room_code', roomCode);
  form.append('subject_code', subjectCode);
  if (file) {
    form.append('file', file);
  }
  return requestJson('/api/ai/room-summary', { method: 'POST', body: form }, 35000);
}

export function aiTimetable({
  subjects = [],
  exams = [],
  targetCgpa = 9.0,
  dailyHours = 4,
  completedTitles = [],
}) {
  return requestJson(
    '/api/ai/timetable',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subjects,
        exams,
        target_cgpa: Number(targetCgpa) || 9.0,
        daily_hours: Number(dailyHours) || 4.0,
        completed_titles: Array.isArray(completedTitles) ? completedTitles : [],
      }),
    },
    30000
  );
}

export function aiEvaluateAnswer({
  subjectCode,
  question,
  maxMarks = 5,
  studentAnswer = '',
  markingScheme = '',
  imageFile = null,
  studentYear = '1st Year',
  studentBranch = 'CSE',
}) {
  const form = new FormData();
  form.append('subject_code', subjectCode || 'PH-101');
  form.append('question', question || '');
  form.append('max_marks', String(Number(maxMarks) || 5));
  form.append('student_answer', studentAnswer || '');
  form.append('marking_scheme', markingScheme || '');
  form.append('student_year', studentYear || '1st Year');
  form.append('student_branch', studentBranch || 'CSE');
  if (imageFile) {
    form.append('image', imageFile);
  }
  return requestJson('/api/ai/evaluate-answer', { method: 'POST', body: form }, 35000);
}

export function aiMockQuestions({
  subjectCode,
  subjectName = '',
  count = 5,
  studentYear = '1st Year',
  studentBranch = 'CSE',
}) {
  return requestJson(
    '/api/ai/mock-questions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject_code: subjectCode || 'PH-101',
        subject_name: subjectName || '',
        count: Number(count) || 5,
        student_year: studentYear || '1st Year',
        student_branch: studentBranch || 'CSE',
      }),
    },
    35000
  );
}

export function getRoomWsUrl(
  roomCode,
  userName = 'Student',
  subjectCode = 'PH-101',
  studentYear = '1st Year',
  studentBranch = 'CSE'
) {
  const params = new URLSearchParams({
    user: userName || 'Student',
    subject: subjectCode || 'PH-101',
    year: studentYear || '1st Year',
    branch: studentBranch || 'CSE',
  });
  return `${WS_BASE}/ws/room/${encodeURIComponent(roomCode)}?${params.toString()}`;
}

export function authConfig() {
  return requestJson('/api/auth/config', { method: 'GET' }, 5000);
}

export function authSendOtp({ email, name = '' }) {
  return requestJson(
    '/api/auth/send-otp',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name }),
    },
    15000
  );
}

export async function authSignup({
  name,
  email,
  password,
  rollNo = '',
  year = '1st Year',
  branch = 'CSE',
  otpCode = '',
}) {
  const data = await requestJson(
    '/api/auth/signup',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, rollNo, year, branch, otpCode }),
    },
    10000
  );
  if (data?.token) setAuthToken(data.token);
  return data;
}

export async function authLogin({ email, password }) {
  const data = await requestJson(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    },
    10000
  );
  if (data?.token) setAuthToken(data.token);
  return data;
}

export function authMe(tokenOverride = '') {
  const token = tokenOverride || getAuthToken();
  if (!token) return Promise.reject(new Error('No auth token'));
  return requestJson(
    '/api/auth/me',
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    },
    6000
  );
}

export function fetchCommunityNotes({
  year = '',
  branch = '',
  subjectCode = '',
  docType = '',
  q = '',
} = {}) {
  const params = new URLSearchParams();
  if (year && year !== 'All') params.set('year', year);
  if (branch && branch !== 'All') params.set('branch', branch);
  if (subjectCode && subjectCode !== 'All') params.set('subject_code', subjectCode);
  if (docType && docType !== 'All') params.set('doc_type', docType);
  if (q && q.trim()) params.set('q', q.trim());
  const qs = params.toString() ? `?${params.toString()}` : '';
  return requestJson(`/api/community/notes${qs}`, { method: 'GET' }, 8000);
}

export function publishCommunityNote({
  title,
  subjectCode,
  year = '1st Year',
  branch = 'CSE',
  docType = 'Notes',
  uploaderName = 'PEC Student',
  description = '',
  fullText = '',
  file = null,
}) {
  const form = new FormData();
  form.append('title', title || '');
  form.append('subject_code', subjectCode || 'PH-101');
  form.append('year', year || '1st Year');
  form.append('branch', branch || 'CSE');
  form.append('doc_type', docType || 'Notes');
  form.append('uploader_name', uploaderName || 'PEC Student');
  form.append('description', description || '');
  form.append('full_text', fullText || '');
  if (file) {
    form.append('file', file);
  }
  return requestJson('/api/community/notes', { method: 'POST', body: form }, 25000);
}

export function upvoteCommunityNote(noteId) {
  return requestJson(
    `/api/community/notes/${encodeURIComponent(noteId)}/upvote`,
    { method: 'POST' },
    6000
  );
}

export function importCommunityNote(noteId) {
  return requestJson(
    `/api/community/notes/${encodeURIComponent(noteId)}/import`,
    { method: 'POST' },
    25000
  );
}
