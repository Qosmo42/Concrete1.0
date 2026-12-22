// Termly demo data, school rules and the maths behind them.
// Everything the screens show is derived from this one state object.

export const NOW = new Date(2027, 0, 22, 9, 10); // demo "today": Thursday 22 January 2027, 09:10
const DAY = 864e5;

export const fmtD = (d) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const dueOf = (a) => {
  const [y, m, d] = a.due.split('-').map(Number);
  const [h, mi] = a.time.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi);
};
export const lateDaysOf = (a) => { const d = dueOf(a); return NOW > d ? Math.ceil((NOW - d) / DAY) : 0; };
export const grade = (p) => (p >= 80 ? 'A' : p >= 75 ? 'A−' : p >= 68 ? 'B+' : p >= 60 ? 'B' : p >= 50 ? 'C+' : p >= 40 ? 'C' : 'D');
export const r1 = (x) => Math.round(x * 10) / 10;
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const uid = () => Math.random().toString(36).slice(2, 8);

export const TEACHERS = ['Priya Rao', 'Arjun Mehta', 'Farah Khan', 'Lina George', 'Omar Siddiqui', 'Kavya Iyer', 'Sneha Pillai', 'Rahul Verma'];
export const ME = 'Priya Rao';

export const ROLES = {
  admin: { role: 'Admin', name: 'Anita Desai', first: 'Anita', ini: 'AD', color: '#5B4BD6', title: 'School admin' },
  teacher: { role: 'Teacher', name: 'Priya Rao', first: 'Priya', ini: 'PR', color: '#14936A', title: 'Maths teacher' },
  student: { role: 'Student', name: 'Aarav Kumar', first: 'Aarav', ini: 'AK', color: '#2B5FD9', title: '10B · Student' },
  principal: { role: 'Principal', name: 'Dr. Vikram Nair', first: 'Dr. Nair', ini: 'VN', color: '#B7791F', title: 'Principal' },
  parent: { role: 'Parent', name: 'Sunita Kumar', first: 'Sunita', ini: 'SK', color: '#A33C7A', title: 'Parent · 2 children' },
};

export const QUESTIONS = () => [
  { id: 'q1', type: 'mcq', text: 'A fair six-sided die is rolled. What is P(even number)?', opts: ['1/6', '1/3', '1/2', '2/3'], ans: 2, pts: 1 },
  { id: 'q2', type: 'mcq', text: 'P(A) = 0.3. What is P(not A)?', opts: ['0.3', '0.7', '1.3', '0.03'], ans: 1, pts: 1 },
  { id: 'q3', type: 'mcq', text: 'Which pair of events is independent?', opts: ['Two cards drawn without replacement', 'Rolling a die and flipping a coin', 'Two counters taken without replacement', 'Choosing two students from one class'], ans: 1, pts: 1 },
  { id: 'q4', type: 'mcq', text: 'Two fair coins are flipped. What is P(two heads)?', opts: ['1/2', '1/3', '1/4', '1/8'], ans: 2, pts: 1 },
  { id: 'q5', type: 'long', text: 'A bag has 4 red and 6 blue counters. Two are taken without replacement. Find P(both red) and explain your method.', guide: [['First probability 4/10', 1], ['Conditional 3/9 (no replacement)', 2], ['Correct product 2/15', 1], ['Explains why the events are dependent', 1]] },
  { id: 'q6', type: 'long', text: 'A game costs ₹10. You win ₹30 with probability 0.2. Find the expected outcome and say whether it is worth playing.', guide: [['Expected winnings 0.2 × 30 = ₹6', 2], ['Expected outcome 6 − 10 = −₹4', 2], ['Interprets the answer in context', 1]] },
];
export const ptsOf = (q) => (q.type === 'mcq' ? q.pts : q.guide.reduce((a, g) => a + Number(g[1] || 0), 0));
export const SAMPLE_ANSWERS = {
  q5: 'First pick red is 4/10. Then there are 3 red left out of 9, so 3/9.\nP(both red) = 4/10 × 3/9 = 12/90 = 2/15.\nWe multiply because both things have to happen one after the other.',
  q6: 'Expected winnings = 0.2 × 30 = ₹6.\nExpected outcome = 6 − 10 = −₹4.\nOn average you lose ₹4 a game, so it isn’t worth playing.',
};

// Aarav's term report: [subject, teacher, %, change vs Term 1, comment]
export const SUBJECTS = [
  ['Mathematics', 'Ms. Priya Rao', 64, -3, 'Strong method; one missing piece of homework affected the total.'],
  ['English', 'Ms. Farah Khan', 71, 4, 'Persuasive writing has improved a lot this term.'],
  ['Physics', 'Mr. Arjun Mehta', 66, 1, 'Good in practicals; revise forces.'],
  ['Chemistry', 'Ms. Lina George', 48, -2, 'Practicals were strong; revise organic reactions.'],
  ['History', 'Mr. Omar Siddiqui', 78, 6, 'Excellent source analysis.'],
  ['Hindi', 'Mrs. Kavya Iyer', 82, 2, 'Confident speaker.'],
];

const S6 = (m, e, p, c, h, hi) => [
  { s: 'Mathematics', t: m, w: 5 }, { s: 'English', t: e, w: 5 }, { s: 'Physics', t: p, w: 4 },
  { s: 'Chemistry', t: c, w: 4 }, { s: 'History', t: h, w: 3 }, { s: 'Hindi', t: hi, w: 3 },
];
const FORMS = () => [
  { id: '10A', year: 10, room: 'Room 108', tutor: 'Arjun Mehta', n: 29, subs: S6('Priya Rao', 'Farah Khan', 'Arjun Mehta', 'Lina George', 'Omar Siddiqui', 'Kavya Iyer') },
  { id: '10B', year: 10, room: 'Room 204', tutor: 'Priya Rao', n: 28, subs: S6(null, 'Farah Khan', 'Arjun Mehta', 'Lina George', 'Omar Siddiqui', 'Kavya Iyer') },
  { id: '10C', year: 10, room: 'Room 112', tutor: 'Lina George', n: 27, subs: S6('Sneha Pillai', 'Farah Khan', null, 'Lina George', 'Omar Siddiqui', 'Kavya Iyer') },
  { id: '10D', year: 10, room: 'Room 115', tutor: 'Omar Siddiqui', n: 30, subs: S6('Sneha Pillai', 'Farah Khan', 'Arjun Mehta', 'Lina George', 'Omar Siddiqui', 'Kavya Iyer') },
  { id: '10E', year: 10, room: 'Lab 1', tutor: 'Farah Khan', n: 26, subs: S6('Sneha Pillai', 'Farah Khan', 'Arjun Mehta', 'Lina George', 'Omar Siddiqui', 'Kavya Iyer') },
  { id: '9A', year: 9, room: 'Room 204', tutor: 'Kavya Iyer', n: 30, subs: S6('Priya Rao', 'Farah Khan', 'Arjun Mehta', 'Lina George', 'Omar Siddiqui', 'Kavya Iyer') },
  { id: '11C', year: 11, room: 'Lab 2', tutor: 'Rahul Verma', n: 18, subs: [{ s: 'Further Maths', t: 'Priya Rao', w: 4 }, { s: 'Physics', t: 'Arjun Mehta', w: 4 }, { s: 'Chemistry', t: 'Lina George', w: 4 }, { s: 'English', t: 'Farah Khan', w: 3 }] },
];

const RESULTS = () => [
  ['10A', 'Mathematics', 'Priya Rao', 71.2, 'ready'], ['10B', 'Mathematics', 'Priya Rao', null, 'notsub'], ['10C', 'Mathematics', 'Priya Rao', 62.8, 'ready'],
  ['10A', 'English', 'Farah Khan', 69.5, 'ready'], ['10B', 'English', 'Farah Khan', 67.3, 'ready', '3 not eligible'], ['10C', 'English', 'Farah Khan', 70.1, 'ready'],
  ['10A', 'Physics', 'Arjun Mehta', 64.1, 'ready'], ['10B', 'Physics', 'Arjun Mehta', null, 'missing', 'Missing marks'], ['10C', 'Physics', 'Arjun Mehta', 63.0, 'ready'],
  ['10A', 'Chemistry', 'Lina George', 66.2, 'ready'], ['10B', 'Chemistry', 'Lina George', 65.4, 'ready'], ['10C', 'Chemistry', 'Lina George', null, 'notsub'],
  ['10A', 'History', 'Omar Siddiqui', 74.0, 'ready'], ['10C', 'History', 'Omar Siddiqui', 72.9, 'ready', '1 changed'],
  ['10A', 'Hindi', 'Kavya Iyer', 73.2, 'ready'], ['10B', 'Hindi', 'Kavya Iyer', 71.6, 'ready'],
].map(([c, s, t, avg, st, flag]) => ({ id: c + '-' + s, c, s, t, avg, st, flag: flag || '', note: '' }));

export const STUDENTS = [
  ['Aarav Kumar', '10B', null, 'Sunita Kumar · mother'], ['Riya Shah', '10A', 97, 'Meena Shah · mother'], ['Kabir Singh', '10B', 79, ''],
  ['Zoya Mirza', '10C', 84, 'Imran Mirza · father'], ['Dev Patel', '10A', 94, 'Anil Patel · father'], ['Ishaan Verma', '10B', 96, 'Pooja Verma · mother'],
  ['Diya Menon', '10B', 92, 'Ravi Menon · father'], ['Meera Iyer', '10C', 88, ''], ['Neha Joshi', '10D', 91, 'Kiran Joshi · mother'], ['Aarav Kumar', '10C', null, 'Sunita Kumar · mother'],
];
export const REGISTER = ['Aarav Kumar', 'Diya Menon', 'Ishaan Verma', 'Kabir Singh', 'Meera Iyer', 'Neha Joshi', 'Rohan Das', 'Sana Ali', 'Dev Patel', 'Riya Shah'];

export const seed = () => ({
  v: 4,
  role: 'admin',
  scr: { admin: 'dashboard', teacher: 'splash', student: 'home', principal: 'overview', parent: 'overview' },
  signedIn: false,
  confirmed: [],
  rules: { minAtt: 85, penalty: 10, maxLate: 3, autoPublish: true, changeNeedsPrincipal: true, notifyParents: true },
  forms: FORMS(),
  draft: { step: 0, title: 'Probability: long answers', subject: 'Mathematics', topic: 'Probability · Year 10 unit 4', cls: ['10B'], type: 'Homework', instr: 'Show your working for every answer. You may use a calculator. Long answers are marked on method as well as the final answer.', file: 'probability-notes.pdf · 1.2 MB', qs: QUESTIONS(), due: '2027-01-21', time: '23:59', ext: true, notify: true, release: true },
  asg: null, sub: null, draftAns: {},
  mark: { crit: {}, com: {}, released: false },
  seenMarks: false,
  q: null,
  exts: [{ id: 'e1', student: 'Aarav Kumar', asg: 'Quadratic equations · Set 4', ask: '+2 days · Sat 24 Jan', reason: 'I was unwell on Monday and Tuesday.', file: 'doctors-note.jpg', st: 'pending', when: '1 day ago' }],
  reg: { taken: false, absent: ['Kabir Singh'], late: [] },
  att: { present: 50, days: 61, abs: [{ id: 'a1', date: 'Mon 19 Jan', st: 'needs' }, { id: 'a2', date: 'Wed 14 Jan', st: 'needs' }, { id: 'a3', date: 'Fri 9 Jan', st: 'needs' }] },
  res: RESULTS(), published: false,
  query: null, maths: 64,
  extraStudents: [],
  messages: [{ from: 'Ms. Priya Rao', text: 'Thanks for the note about Monday. I’ve marked it as illness.', when: '20 Jan' }],
  notifs: [{ id: 'n0', to: 'admin', title: '10B Mathematics has no teacher', body: 'Assign one in Classes & subjects before term starts.', go: ['admin', 'classes'], read: false }],
  activity: [
    { who: 'principal', text: 'Dr. Nair approved Year 7–9 results', sub: 'Term 2 results · yesterday' },
    { who: 'parent', text: '12 parents joined today', sub: 'Invites from 20 Jan' },
  ],
});

/* ---------- derived values ---------- */
export const myClasses = (S) => S.forms.flatMap((f) => f.subs.filter((x) => x.t === ME).map((x) => ({ id: f.id + '-' + x.s, form: f.id, s: x.s, n: f.n, room: f.room, w: x.w })));
export const gaps = (S) => S.forms.flatMap((f) => f.subs.filter((x) => !x.t).map((x) => ({ form: f.id, s: x.s })));
export const attPct = (S) => r1((S.att.present / S.att.days) * 100);
export const eligible = (S) => attPct(S) >= S.rules.minAtt;
export const daysToRecover = (S) => { const m = S.rules.minAtt / 100; let x = 0; while ((S.att.present + x) / (S.att.days + x) < m && x < 200) x++; return x; };
export const score = (S) => {
  const a = S.asg, sub = S.sub; if (!a || !sub) return null;
  let mcq = 0, mcqT = 0, lon = 0, lonT = 0;
  for (const q of a.qs) {
    if (q.type === 'mcq') { mcqT += q.pts; if (sub.ans[q.id] === q.ans) mcq += q.pts; }
    else { lonT += ptsOf(q); const c = S.mark.crit[q.id] || []; q.guide.forEach((g, i) => { if (c[i]) lon += Number(g[1]); }); }
  }
  const tot = mcqT + lonT, raw = tot ? ((mcq + lon) / tot) * 100 : 0, pen = Math.min(100, sub.late * S.rules.penalty), fin = raw * (1 - pen / 100);
  return { mcq, mcqT, lon, lonT, raw: r1(raw), pen, fin: r1(fin) };
};
export const qScore = (S, q) => {
  if (q.type === 'mcq') return S.sub && S.sub.ans[q.id] === q.ans ? q.pts : 0;
  const c = S.mark.crit[q.id] || []; return q.guide.reduce((x, g, j) => x + (c[j] ? Number(g[1]) : 0), 0);
};
export const overall = (S) => { const v = SUBJECTS.map((x, i) => (i === 0 ? S.maths : x[2])); return r1(v.reduce((a, b) => a + b, 0) / v.length); };
export const approvedCount = (S) => S.res.filter((r) => r.st === 'approved').length;

export const journey = (S) => {
  const has10B = S.forms.find((f) => f.id === '10B').subs.find((x) => x.s === 'Mathematics').t === ME;
  const my = S.res.find((r) => r.id === '10B-Mathematics');
  return [
    { t: 'Admin assigns 10B Mathematics to Ms. Rao', done: has10B, go: ['admin', 'classes'] },
    { t: 'Ms. Rao signs in and confirms her classes', done: S.signedIn && S.confirmed.length > 0, go: ['teacher', S.signedIn ? 'first' : 'splash'] },
    { t: 'Ms. Rao creates and publishes an assignment', done: !!S.asg, go: ['teacher', 'assignments'] },
    { t: 'Aarav is notified and submits his work', done: !!S.sub, go: ['student', 'home'] },
    { t: 'Ms. Rao marks long answers and releases marks', done: S.mark.released, go: ['teacher', 'marking'] },
    { t: 'Aarav sees his marks and reviews his answers', done: S.seenMarks, go: ['student', 'marks'] },
    { t: 'Ms. Rao submits 10B term results', done: !!my && my.st !== 'notsub', go: ['teacher', 'results'] },
    { t: 'Dr. Nair approves every Year 10 class', done: S.res.every((r) => r.st === 'approved'), go: ['principal', 'approvals'] },
    { t: 'Results Day: the report is published', done: S.published, go: ['principal', 'approvals'] },
    { t: 'Sunita reads the report and questions a mark', done: !!S.query, go: ['parent', 'results'] },
    { t: 'Ms. Rao reviews the query and proposes a mark', done: !!S.query && S.query.st !== 'teacher', go: ['teacher', 'queries'] },
    { t: 'Dr. Nair decides; the family is told', done: !!S.query && ['changed', 'kept'].includes(S.query.st), go: ['principal', 'queries'] },
  ];
};
