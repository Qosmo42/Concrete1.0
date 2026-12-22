import { useState, useEffect } from 'react';
import { useApp } from './store.jsx';
import { TEACHERS, STUDENTS, attPct, gaps, approvedCount, uid, score } from './data.js';
import { I, B, Btn, IconBtn, Chip, CB, SW, Stat, Card, PageHead, Tabs, Drawer, Note, Row, Av, Bar, initials } from './ui.jsx';
import { SimplePage } from './common.jsx';

const color = (n) => ({ 'Priya Rao': '#14936A', 'Arjun Mehta': '#14936A', 'Lina George': '#14936A', 'Omar Siddiqui': '#14936A', 'Farah Khan': '#14936A', 'Kavya Iyer': '#14936A' }[n] || '#64706B');

/* ---------- shared drawers ---------- */
function ImportDrawer({ onClose }) {
  const { up, toast, log } = useApp();
  return (
    <Drawer title="Import students" sub="students-term2.csv · checked before anything is added" onClose={onClose}
      foot={<><div className="sp" /><Btn onClick={onClose}>Cancel</Btn><Btn k="p" icon="upload" onClick={() => { up((s) => log(s, 'admin', 'Anita imported 312 students', 'CSV import · just now')); toast('312 students imported · 2 rows need fixing'); onClose(); }}>Import 312 students</Btn></>}>
      <div className="grid g3"><Stat label="Rows found" value="314" /><Stat label="Ready" value="312" badge="No problems" k="ok" /><Stat label="Need fixing" value="2" badge="Not imported yet" k="warn" /></div>
      <Card title="Rows that need fixing" flush>
        <Row><div style={{ flex: 1 }}><div className="strong">Row 118 · Kabir Singh</div><div className="small muted">10B</div></div><B k="warn">No guardian email</B></Row>
        <Row><div style={{ flex: 1 }}><div className="strong">Row 241 · Aarav Kumar</div><div className="small muted">10C</div></div><B k="warn">Possible duplicate</B></Row>
      </Card>
      <Note>We check every row matches a class, has a guardian contact and isn’t a duplicate.</Note>
    </Drawer>
  );
}
function AddStudentDrawer({ onClose }) {
  const { up, toast, log } = useApp();
  const [f, setF] = useState({ name: '', cls: '10B', guardian: '', email: '' });
  return (
    <Drawer title="Add student" sub="New student record · Term 2" onClose={onClose}
      foot={<><div className="sp" /><Btn onClick={onClose}>Cancel</Btn><Btn k="p" icon="check" disabled={!f.name.trim()} onClick={() => { up((s) => { s.extraStudents.push([f.name, f.cls, 100, f.guardian ? f.guardian + ' · guardian' : '']); log(s, 'admin', `Anita added ${f.name} to ${f.cls}`, 'Student records · just now'); }); toast(`${f.name} added to ${f.cls}${f.email ? ' · guardian invited' : ''}`); onClose(); }}>Save student</Btn></>}>
      <label className="f">Full name<input className="inp" id="as-name" placeholder="e.g. Ishaan Verma" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label className="f">Class<select className="inp" value={f.cls} onChange={(e) => setF({ ...f, cls: e.target.value })}>{['9A', '10A', '10B', '10C', '10D', '10E', '11C'].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="f">Guardian name<input className="inp" id="as-guardian" placeholder="e.g. Pooja Verma" value={f.guardian} onChange={(e) => setF({ ...f, guardian: e.target.value })} /></label>
      <label className="f">Guardian email<input className="inp" id="as-email" type="email" placeholder="name@example.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      <Note>After you save, the guardian gets an invite code and the student appears on every teacher’s class list.</Note>
    </Drawer>
  );
}

/* ---------- Dashboard ---------- */
export function AdminDashboard() {
  const { S, go } = useApp();
  const [drawer, setDrawer] = useState(null);
  const g = gaps(S);
  const appr = approvedCount(S);
  const missing = S.res.filter((r) => ['notsub', 'missing'].includes(r.st)).length;
  const setup = [
    ['Term dates & Results Day', true], ['Classes & subjects', true], ['Teachers assigned', !g.length, g.length + ' gaps', 'Assign', () => go('admin', 'classes')], ['Rosters imported', true],
    ['School rules set', true], ['Grading scale', true], ['Parent invites · 92% joined', false, '', 'Resend 48', null], ['Term results', !missing, missing + ' classes missing', 'Remind', () => go('admin', 'results')],
  ];
  const done = setup.filter((x) => x[1]).length;
  const years = [['Year 7', 95], ['Year 8', 93], ['Year 9', 92], ['Year 10', 89], ['Year 11', 91]];
  const fixes = [
    ...g.map((x) => ['book', `${x.form} has no ${x.s} teacher`, 'Students can’t get work in this subject', () => go('admin', 'classes')]),
    ['users', '4 students have no guardian', 'Parents can’t be invited yet', () => go('admin', 'guardians')],
    ['user', '1 possible duplicate record', 'Aarav Kumar · 10B and 10C', () => go('admin', 'students')],
  ];
  return (
    <>
      <PageHead title="Good morning, Anita" sub="Term 2 · Week 3 · 612 students · 38 staff">
        <IconBtn icon="bell" label="Notifications" /><Btn icon="upload" onClick={() => setDrawer('import')}>Import CSV</Btn><Btn k="p" icon="plus" onClick={() => setDrawer('add')}>Add student</Btn>
      </PageHead>
      <div className="grid g4">
        <Stat label="Students" icon="user" value={612 + S.extraStudents.length} badge="+4 joined this week" k="ok" />
        <Stat label="Average attendance" icon="checkbox" value="92.4%" badge="Up 0.6 vs last week" k="ok" />
        <Stat label="Below 85%" icon="alert" value="23" badge="Not eligible for finals yet" k="bad" />
        <Stat label="Results Day" icon="cal" value={S.published ? 'Today' : '8 days'} badge={`Fri 30 Jan · ${appr}/16 approved`} k="acc" />
      </div>
      <div className="split">
        <div className="col">
          <Card title="Term setup" count={`${done} of 8 done`} countK="g">
            <div className="bar" style={{ marginBottom: 16 }}><i style={{ width: (done / 8) * 100 + '%' }} /></div>
            <div className="grid g2" style={{ gap: 10 }}>
              {setup.map(([t, ok, sub, act, fn]) => (
                <div key={t} className="crit" style={{ background: ok ? 'var(--bg)' : 'var(--accs)', minHeight: 48 }}>
                  {ok ? <span className="av" style={{ width: 20, height: 20, background: 'var(--g)' }}><I n="check" s={12} c="#fff" w={3} /></span> : <span style={{ width: 20, height: 20, borderRadius: '50%', border: '1.5px solid var(--warn)', flex: 'none' }} />}
                  <span style={{ flex: 1 }}>{t}{!ok && sub ? ' · ' + sub : ''}</span>
                  {!ok && act && <button className="link" onClick={fn || undefined}>{act}</button>}
                </div>
              ))}
            </div>
          </Card>
          <Card title="Attendance by year" right={<span className="small muted">This term</span>}>
            <div style={{ position: 'relative', height: 200, display: 'flex', alignItems: 'flex-end', gap: '6%', padding: '0 4% 28px 60px' }}>
              <div style={{ position: 'absolute', left: 60, right: 0, bottom: 28 + ((85 - 70) / 30) * 172, borderTop: '1.5px solid var(--bad)' }}><span className="small" style={{ position: 'absolute', left: -58, top: -10, color: 'var(--bad)' }}>85% rule</span></div>
              {years.map(([y, v]) => (
                <div key={y} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
                  <div style={{ width: '100%', maxWidth: 64, height: ((v - 70) / 30) * 172, background: v < 90 ? 'var(--acc)' : 'var(--g)', borderRadius: '8px 8px 0 0' }} />
                  <div className="small muted" style={{ position: 'absolute', bottom: 4 }}>{y} · {v}%</div>
                </div>
              ))}
            </div>
          </Card>
        </div>
        <div className="col">
          <Card title="Data to fix" flush count={fixes.length}>
            {fixes.map(([ic, t, s, fn], i) => (
              <Row key={i}><span className="av" style={{ width: 34, height: 34, borderRadius: 9, background: 'var(--accs)', color: 'var(--warn)' }}><I n={ic} s={16} /></span><div style={{ flex: 1 }}><div className="strong">{t}</div><div className="small muted">{s}</div></div><Btn s onClick={fn}>Fix</Btn></Row>
            ))}
          </Card>
          <Card title="Recent activity" flush>
            {S.activity.slice(0, 4).map((a, i) => <Row key={i}><Av who={a.who} s={30} /><div style={{ flex: 1 }}><div className="strong">{a.text}</div><div className="small muted">{a.sub}</div></div></Row>)}
          </Card>
        </div>
      </div>
      {drawer === 'import' && <ImportDrawer onClose={() => setDrawer(null)} />}
      {drawer === 'add' && <AddStudentDrawer onClose={() => setDrawer(null)} />}
    </>
  );
}

/* ---------- Classes & subjects ---------- */
export function AdminClasses() {
  const { S, up, toast, notify, log } = useApp();
  const [tab, setTab] = useState('classes');
  const [yr, setYr] = useState('All years');
  const [sel, setSel] = useState('10B');
  const [drawer, setDrawer] = useState(null);
  const [edit, setEdit] = useState(null);
  const g = gaps(S);
  const forms = S.forms.filter((f) => yr === 'All years' || 'Year ' + f.year === yr);
  const cur = S.forms.find((f) => f.id === sel) || S.forms[0];
  const subjects = [...new Set(S.forms.flatMap((f) => f.subs.map((x) => x.s)))];
  const assign = (formId, subj, t) => {
    up((s) => {
      const f = s.forms.find((x) => x.id === formId);
      f.subs.find((x) => x.s === subj).t = t || null;
      if (t === 'Priya Rao') notify(s, { to: 'teacher', title: `You’ve been given ${formId} ${subj}`, body: 'It’s on your class list from your next sign-in.', go: ['teacher', s.signedIn ? 'today' : 'signin'] });
      if (t) log(s, 'admin', `Anita assigned ${t} to ${formId} ${subj}`, 'Classes & subjects · just now');
      if (!s.forms.some((x) => x.subs.some((y) => !y.t))) s.notifs.filter((n) => n.to === 'admin').forEach((n) => { n.read = true; });
    });
    if (t) toast(`${t} now teaches ${formId} ${subj} · they’ve been notified`);
  };
  return (
    <>
      <PageHead title="Classes & subjects" sub={`Term 2 · ${S.forms.length} classes · ${subjects.length} subjects · 38 teachers`}>
        <Btn icon="upload" onClick={() => setDrawer('timetable')}>Import timetable</Btn><Btn k="p" icon="plus" onClick={() => setDrawer('new')}>New class</Btn>
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[['classes', `Classes · ${S.forms.length}`], ['subjects', `Subjects · ${subjects.length}`], ['teachers', 'Teacher assignments']]} />
      {g.length > 0 && (
        <Note k="w" action={<Btn s onClick={() => { setTab('classes'); setYr('All years'); setSel(g[0].form); }}>Fix now</Btn>}>
          <b>{g.length} gap{g.length > 1 ? 's' : ''} before the term can run smoothly:</b> {g.map((x) => `${x.form} has no ${x.s} teacher`).join(', ')}.
        </Note>
      )}
      {tab === 'classes' && (
        <div className="split wide-r">
          <Card flush>
            <div className="row g8 wrap" style={{ padding: '14px 16px' }}>{['All years', 'Year 9', 'Year 10', 'Year 11'].map((y) => <Chip key={y} check={false} on={yr === y} onClick={() => setYr(y)}><span className={yr === y ? '' : ''}>{y}</span></Chip>)}</div>
            <div className="tscroll"><table>
              <thead><tr><th>Class</th><th>Form tutor</th><th>Students</th><th>Subjects staffed</th><th>Status</th></tr></thead>
              <tbody>{forms.map((f) => {
                const staffed = f.subs.filter((x) => x.t).length, gap = f.subs.length - staffed;
                return (
                  <tr key={f.id} className={'click' + (f.id === cur.id ? ' sel' : '')} onClick={() => setSel(f.id)}>
                    <td><div className="strong">{f.id}</div><div className="small muted">{f.room}</div></td>
                    <td><span className="row g8"><Av s={26} ini={initials(f.tutor)} color={color(f.tutor)} />{f.tutor}</span></td>
                    <td>{f.n}</td>
                    <td><span className="row g6">{f.subs.map((x, i) => <i key={i} style={{ width: 10, height: 10, borderRadius: 2, background: x.t ? 'var(--g)' : 'var(--acc)', display: 'inline-block' }} />)}<span className="small muted">{staffed}/{f.subs.length}</span></span></td>
                    <td>{gap ? <B k="warn">{gap} subject{gap > 1 ? 's' : ''} unstaffed</B> : <B k="ok">Ready</B>}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          </Card>
          <Card>
            <div className="row" style={{ alignItems: 'flex-start' }}><div style={{ flex: 1 }}><h2>Class {cur.id}</h2><div className="small muted">Year {cur.year} · {cur.room} · {cur.n} students</div></div></div>
            <div className="crit" style={{ margin: '16px 0', background: 'var(--bg)' }}><Av s={30} ini={initials(cur.tutor)} color={color(cur.tutor)} /><div><div className="strong">{cur.tutor}</div><div className="small muted">Form tutor · takes the register</div></div></div>
            <div className="ov" style={{ marginBottom: 6 }}>Subjects & teachers</div>
            {cur.subs.map((x) => (
              <div key={x.s} className="row" style={{ padding: '9px 0', borderTop: '1px solid var(--line)', gap: 10 }}>
                <span style={{ flex: 1 }} className={x.t ? '' : 'strong'}>{x.s}</span>
                {x.t ? <span className="row g8"><Av s={22} ini={initials(x.t)} color={color(x.t)} /><span className="small">{x.t}</span></span>
                  : <select className="inp" aria-label={`Teacher for ${cur.id} ${x.s}`} style={{ height: 34, width: 170, fontSize: 13, background: 'var(--accs)', borderColor: '#E3B35A' }} value="" onChange={(e) => assign(cur.id, x.s, e.target.value)}><option value="">Assign teacher…</option>{TEACHERS.map((t) => <option key={t} value={t}>{t}</option>)}</select>}
                <span className="small muted" style={{ width: 52, textAlign: 'right' }}>{x.w} / week</span>
              </div>
            ))}
            <Note icon="bell">Changes here update each teacher’s classes and notify them automatically.</Note>
            <div className="grid g2" style={{ marginTop: 14 }}><Btn onClick={() => setEdit(clone2(cur))}>Edit class</Btn><Btn k="p" icon="plus" onClick={() => setEdit(clone2(cur))}>Assign teacher</Btn></div>
          </Card>
        </div>
      )}
      {tab === 'subjects' && (
        <Card flush><div className="tscroll"><table><thead><tr><th>Subject</th><th>Classes</th><th>Teachers</th><th>Status</th></tr></thead><tbody>
          {subjects.map((sub) => { const rows = S.forms.flatMap((f) => f.subs.filter((x) => x.s === sub).map((x) => ({ f: f.id, t: x.t }))); const un = rows.filter((r) => !r.t); return (
            <tr key={sub}><td className="strong">{sub}</td><td>{rows.map((r) => r.f).join(', ')}</td><td>{[...new Set(rows.map((r) => r.t).filter(Boolean))].join(', ')}</td><td>{un.length ? <B k="warn">{un.map((r) => r.f).join(', ')} unstaffed</B> : <B k="ok">Fully staffed</B>}</td></tr>); })}
        </tbody></table></div></Card>
      )}
      {tab === 'teachers' && (
        <Card flush><div className="tscroll"><table><thead><tr><th>Teacher</th><th>Classes</th><th>Periods / week</th><th>Status</th></tr></thead><tbody>
          {TEACHERS.map((t) => { const cls = S.forms.flatMap((f) => f.subs.filter((x) => x.t === t).map((x) => ({ l: `${f.id} ${x.s}`, w: x.w }))); return (
            <tr key={t}><td><span className="row g8"><Av s={26} ini={initials(t)} color={color(t)} /><b>{t}</b></span></td><td className="small">{cls.map((c) => c.l).join(', ') || '—'}</td><td>{cls.reduce((a, c) => a + c.w, 0)}</td><td>{cls.length ? <B k="ok">{cls.length} classes</B> : <B k="warn">No classes</B>}</td></tr>); })}
        </tbody></table></div></Card>
      )}
      {edit && (
        <Drawer title={`Edit class ${edit.id}`} sub="Changes apply from the next lesson" onClose={() => setEdit(null)}
          foot={<><div className="sp" /><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn k="p" icon="check" onClick={() => { const before = S.forms.find((f) => f.id === edit.id); up((s) => { const i = s.forms.findIndex((f) => f.id === edit.id); s.forms[i] = edit; }); edit.subs.forEach((x, i) => { if (x.t && x.t !== before.subs[i].t) assign(edit.id, x.s, x.t); }); toast(`Class ${edit.id} saved`); setEdit(null); }}>Save class</Btn></>}>
          <div className="grid g2"><label className="f">Room<input className="inp" id="ec-room" value={edit.room} onChange={(e) => setEdit({ ...edit, room: e.target.value })} /></label><label className="f">Form tutor<select className="inp" value={edit.tutor} onChange={(e) => setEdit({ ...edit, tutor: e.target.value })}>{TEACHERS.map((t) => <option key={t}>{t}</option>)}</select></label></div>
          <div className="ov">Subject teachers</div>
          {edit.subs.map((x, i) => (
            <label key={x.s} className="f" style={{ fontWeight: 500 }}>{x.s}<select className="inp" value={x.t || ''} onChange={(e) => { const subs = edit.subs.map((y, j) => (j === i ? { ...y, t: e.target.value || null } : y)); setEdit({ ...edit, subs }); }}><option value="">Unassigned</option>{TEACHERS.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
          ))}
        </Drawer>
      )}
      {drawer === 'timetable' && (
        <Drawer title="Import timetable" sub="timetable-term2.xlsx · 42 lessons" onClose={() => setDrawer(null)} foot={<><div className="sp" /><Btn onClick={() => setDrawer(null)}>Cancel</Btn><Btn k="p" icon="upload" onClick={() => { toast('40 lessons imported · 2 need a teacher'); setDrawer(null); }}>Import 40 lessons</Btn></>}>
          <div className="grid g3"><Stat label="Lessons" value="42" /><Stat label="Matched" value="40" badge="Class & teacher" k="ok" /><Stat label="Need a teacher" value={g.length} badge="See the gaps" k="warn" /></div>
          <Note>Lessons without a teacher show up as gaps on this page, so nothing is missed.</Note>
        </Drawer>
      )}
      {drawer === 'new' && <NewClassDrawer onClose={() => setDrawer(null)} onMade={(id) => { setSel(id); setTab('classes'); setYr('All years'); }} />}
    </>
  );
}
const clone2 = (o) => JSON.parse(JSON.stringify(o));
function NewClassDrawer({ onClose, onMade }) {
  const { up, toast } = useApp();
  const [f, setF] = useState({ id: '10F', year: 10, room: 'Room 120', tutor: 'Sneha Pillai', n: 0 });
  return (
    <Drawer title="New class" sub="Teachers see it as soon as you assign them" onClose={onClose}
      foot={<><div className="sp" /><Btn onClick={onClose}>Cancel</Btn><Btn k="p" icon="check" disabled={!f.id.trim()} onClick={() => { up((s) => { s.forms.push({ ...f, year: Number(f.year), subs: ['Mathematics', 'English', 'Physics', 'Chemistry', 'History', 'Hindi'].map((x) => ({ s: x, t: null, w: 4 })) }); }); toast(`Class ${f.id} created · assign its teachers`); onMade(f.id); onClose(); }}>Create class</Btn></>}>
      <div className="grid g2"><label className="f">Class name<input className="inp" id="nc-id" value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })} /></label><label className="f">Year<select className="inp" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })}>{[7, 8, 9, 10, 11].map((y) => <option key={y} value={y}>Year {y}</option>)}</select></label></div>
      <div className="grid g2"><label className="f">Room<input className="inp" id="nc-room" value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} /></label><label className="f">Form tutor<select className="inp" value={f.tutor} onChange={(e) => setF({ ...f, tutor: e.target.value })}>{TEACHERS.map((t) => <option key={t}>{t}</option>)}</select></label></div>
      <Note>The class starts with the six core subjects, all unassigned. They show as gaps until you assign teachers.</Note>
    </Drawer>
  );
}

/* ---------- Students (Figma: Student records, with the rules built in) ---------- */
const ROSTER = (S) => [
  ['Aarav Kumar', '10B', 'GF-10B-014', attPct(S), 'Sunita Kumar (mother) · notified 20 Jan', 15],
  ['Kabir Singh', '10B', 'GF-10B-021', 79, '', 15], ['Zoya Mirza', '10A', 'GF-10A-007', 84, 'Imran Mirza (father)', 15],
  ['Ritika Bose', '9A', 'GF-9A-030', 81, 'Anjali Bose (mother)', 14], ['Dev Patel', '11C', 'GF-11C-002', 77, 'Anil Patel (father)', 16],
  ['Ananya Rao', '10C', 'GF-10C-018', 83, 'Suresh Rao (father)', 15], ['Tanvi Shetty', '9B', 'GF-9B-011', 80, 'Kavita Shetty (mother)', 14],
  ['Yusuf Khan', '8A', 'GF-8A-025', 84, 'Farhan Khan (father)', 13], ['Riya Shah', '10A', 'GF-10A-003', 97, 'Meena Shah (mother)', 15],
  ['Ishaan Verma', '10B', 'GF-10B-029', 96, 'Pooja Verma (mother)', 15], ['Diya Menon', '10B', 'GF-10B-008', 92, 'Ravi Menon (father)', 15],
  ...S.extraStudents.map((x, i) => [x[0], x[1], `GF-${x[1]}-1${String(i).padStart(2, '0')}`, 100, x[3] || '', 15]),
].map(([n, c, id, a, g, age]) => ({ n, c, id, a, g, age }));

export function AdminStudents() {
  const { S, up, go } = useApp();
  const [q, setQ] = useState('');
  const [year, setYear] = useState('All');
  const [cls, setCls] = useState('All');
  const [low, setLow] = useState(true);
  const [selN, setSelN] = useState('Aarav Kumar');
  const [drawer, setDrawer] = useState(null);
  const all = ROSTER(S);
  const min = S.rules.minAtt;
  const list = all.filter((x) => (!low || x.a < min) && (year === 'All' || x.c.startsWith(year)) && (cls === 'All' || x.c === cls) && (x.n + x.id).toLowerCase().includes(q.toLowerCase()));
  const cur = all.find((x) => x.n === selN) || all[0];
  const st = (a) => (a >= min ? ['ok', 'On track'] : a < 80 ? ['bad', 'Not eligible'] : ['acc', 'At risk']);
  const need = (() => { let x = 0; const p = Math.round((cur.a / 100) * 61); while ((p + x) / (61 + x) < min / 100 && x < 99) x++; return x; })();
  return (
    <>
      <PageHead title="Students" sub={`${612 + S.extraStudents.length} students · 24 classes · Term 2`}>
        <Btn icon="upload" onClick={() => setDrawer('import')}>Import CSV</Btn><Btn k="p" icon="plus" onClick={() => setDrawer('add')}>Add student</Btn>
      </PageHead>
      <div className="row g8 wrap">
        <div style={{ position: 'relative', flex: 1, minWidth: 240 }}><span style={{ position: 'absolute', left: 12, top: 12 }}><I n="search" s={17} c="var(--i4)" /></span><input className="inp" id="st-search" style={{ paddingLeft: 38 }} placeholder="Search by name or student ID" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="inp" aria-label="Year" style={{ width: 120 }} value={year} onChange={(e) => setYear(e.target.value)}>{['All', '8', '9', '10', '11'].map((y) => <option key={y} value={y}>Year: {y}</option>)}</select>
        <select className="inp" aria-label="Class" style={{ width: 130 }} value={cls} onChange={(e) => setCls(e.target.value)}>{['All', '8A', '9A', '9B', '10A', '10B', '10C', '11C'].map((c) => <option key={c} value={c}>Class: {c}</option>)}</select>
        <button className={'chip'} style={low ? { background: 'var(--bads)', borderColor: '#E8B4AE', color: 'var(--bad)' } : null} aria-pressed={low} onClick={() => setLow(!low)}><I n="alert" s={14} />Below {min}% · 23{low && <I n="x" s={13} />}</button>
      </div>
      <div className="split wide-r">
        <Card flush>
          <div className="tscroll"><table><thead><tr><th>Student</th><th>Class</th><th>Attendance</th><th>Status</th></tr></thead><tbody>
            {list.map((x) => { const [k, l] = st(x.a); return (
              <tr key={x.id} className={'click' + (x.n === cur.n ? ' sel' : '')} onClick={() => setSelN(x.n)}>
                <td><span className="row g12"><Av s={32} ini={initials(x.n)} color="#2B5FD9" /><span><b>{x.n}</b><div className="small muted">{x.id}</div></span></span></td><td>{x.c}</td>
                <td><span className="row g8"><span style={{ width: 70 }}><Bar p={x.a} c={x.a >= min ? 'var(--g)' : 'var(--bad)'} /></span><span className="small" style={{ color: x.a >= min ? 'var(--i7)' : 'var(--bad)', fontWeight: 600 }}>{x.a}%</span></span></td>
                <td><B k={k}>{l}</B></td>
              </tr>); })}
            {!list.length && <tr><td colSpan="4" className="muted">No students match these filters.</td></tr>}
          </tbody></table></div>
        </Card>
        <Card>
          <div className="row"><Av s={48} ini={initials(cur.n)} color="#2B5FD9" /><div style={{ flex: 1 }}><h2>{cur.n}</h2><div className="small muted">{cur.c} · {cur.id} · Age {cur.age}</div></div></div>
          <div className="card" style={{ background: cur.a >= min ? 'var(--gs)' : 'var(--bads)', border: 0, margin: '16px 0' }}>
            <div className="row"><span style={{ flex: 1 }}>Attendance this term</span><b style={{ fontFamily: 'var(--h)', fontSize: 30, color: cur.a >= min ? 'var(--g)' : 'var(--bad)' }}>{cur.a}%</b></div>
            <div style={{ margin: '8px 0' }}><Bar p={cur.a} c={cur.a >= min ? 'var(--g)' : 'var(--bad)'} mark={min} /></div>
            <div className="small">{cur.a >= min ? 'Above the line: can sit final exams.' : `Needs ${min}% to sit finals. Present every day for ${need} more school days gets ${cur.n.split(' ')[0]} back above the line.`}</div>
          </div>
          {[['Guardian', cur.g || 'Missing · invite needed'], ['Form tutor', S.forms.find((f) => f.id === cur.c) ? S.forms.find((f) => f.id === cur.c).tutor : 'Priya Rao'], ['Subjects', 'Maths, English, Physics, Chemistry, History, Hindi'], ['Absences', cur.n === 'Aarav Kumar' ? `${S.att.days - S.att.present} days · ${8 + S.att.abs.filter((a) => a.st !== 'needs').length} with a reason` : `${Math.round(61 * (1 - cur.a / 100))} days`]].map(([k, v]) => <div key={k} style={{ marginBottom: 10 }}><div className="small muted">{k}</div><div style={{ color: k === 'Guardian' && !cur.g ? 'var(--bad)' : '' }}>{v}</div></div>)}
          <div className="grid g2" style={{ marginTop: 16 }}><Btn icon="msg" disabled={!cur.g} onClick={() => { up((s) => { s.profileOf = cur.n; }); go('admin', 'profile'); setTimeout(() => window.dispatchEvent(new Event('termly:msg')), 50); }}>Message guardian</Btn><Btn k="p" onClick={() => { up((s) => { s.profileOf = cur.n; }); go('admin', 'profile'); }}>Open profile</Btn></div>
        </Card>
      </div>
      {drawer === 'import' && <ImportDrawer onClose={() => setDrawer(null)} />}
      {drawer === 'add' && <AddStudentDrawer onClose={() => setDrawer(null)} />}
    </>
  );
}

/* ---------- Student profile (full page) + message guardian drawer ---------- */
export function AdminProfile() {
  const { S, go, toast, up, log } = useApp();
  const all = ROSTER(S);
  const cur = all.find((x) => x.n === (S.profileOf || 'Aarav Kumar')) || all[0];
  const min = S.rules.minAtt;
  const [tab, setTab] = useState('Overview');
  const [msg, setMsg] = useState(null);
  const [topic, setTopic] = useState('Attendance below 85%');
  useEffect(() => { const h = () => openMsg(); window.addEventListener('termly:msg', h); return () => window.removeEventListener('termly:msg', h); });
  const gName = cur.g ? cur.g.split(' (')[0] : '';
  const openMsg = () => setMsg(`Hi ${gName.split(' ')[0]}, ${cur.n.split(' ')[0]}’s attendance is ${cur.a}%, below the ${min}% needed to sit final exams. ${cur.n === 'Aarav Kumar' ? `${S.att.abs.filter((a) => a.st === 'needs').length} absences still need a reason: you can explain them in Termly, and a doctor’s note counts the days as present.` : 'Could you explain recent absences in Termly?'} Ms. Priya Rao, his form tutor, is copied in.`);
  const isA = cur.n === 'Aarav Kumar';
  const cells = Array.from({ length: 20 }, (_, i) => ([1, 7, 15, 19].includes(i) ? 'a' : i === 5 ? 'l' : ''));
  return (
    <>
      <div className="crumb"><button className="link" style={{ color: 'var(--i4)', fontWeight: 400 }} onClick={() => go('admin', 'students')}>Students</button><I n="chev" s={13} /><span className="cur">{cur.n}</span></div>
      <div className="phead">
        <Av s={64} ini={initials(cur.n)} color="#2B5FD9" />
        <div className="ph-l"><h1 style={{ fontSize: 36 }}>{cur.n}</h1><div className="ph-sub">{cur.c} · {cur.id} · Age {cur.age} · at Greenfield since Year 7 (2023)</div>
          <div className="row g8 wrap">{cur.a < min && <B k="bad">Below {min}% attendance</B>}{isA && S.att.abs.some((a) => a.st === 'sent') && <B k="acc">Medical note with principal</B>}<B k="n">Form tutor: {S.forms.find((f) => f.id === cur.c) ? S.forms.find((f) => f.id === cur.c).tutor : 'Priya Rao'}</B></div></div>
        <div className="ph-r"><Btn icon="msg" disabled={!cur.g} onClick={openMsg}>Message guardian</Btn><Btn k="p" onClick={() => toast('Record saved')}>Edit record</Btn></div>
      </div>
      <div className="tabline">{['Overview', 'Attendance', 'Marks & results', 'Guardians', 'Documents', 'History'].map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === 'Overview' ? (
        <div className="split">
          <div className="col">
            <Card title="Attendance this term" right={<B k={cur.a >= min ? 'ok' : 'bad'}>{cur.a >= min ? 'Eligible' : 'Not eligible yet'}</B>}>
              <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
                <div><div className="bignum" style={{ fontSize: 40, color: cur.a >= min ? 'var(--g)' : 'var(--bad)' }}>{cur.a}%</div><div className="small muted">{isA ? S.att.present : Math.round(61 * cur.a / 100)} of 61 days</div></div>
                <div style={{ flex: 1 }}><Bar p={cur.a} c={cur.a >= min ? 'var(--g)' : 'var(--bad)'} mark={min} /><div className="heat" style={{ gridTemplateColumns: 'repeat(20,minmax(0,1fr))', gap: 4, marginTop: 10 }}>{cells.map((c, i) => <i key={i} className={c} style={{ height: 16 }} />)}</div></div>
              </div>
              <div className="small" style={{ marginTop: 12 }}>{cur.a >= min ? 'Above the line.' : `Needs to be present every day for the next ${Math.max(1, Math.round((min / 100 * 61 - cur.a / 100 * 61) / (1 - min / 100)))} school days to get back above ${min}%.`}{isA && S.att.abs.some((a) => a.st === 'sent') ? ' A doctor’s note is waiting for the principal.' : ''}</div>
            </Card>
            <Card title="Subjects & latest marks" flush right={<span className="small muted">Term 1 result: B · 66%</span>}>
              {[['Mathematics', 'Priya Rao', isA && S.mark.released ? `acc::Late −${S.rules.penalty}% on last task` : 'n::Waiting on marks', isA && S.mark.released ? score(S).fin + '%' : '—'], ['English', 'Farah Khan', 'ok::Improving', 'B+'], ['Physics', 'Arjun Mehta', 'n::Steady', '9/10'], ['History', 'Omar Siddiqui', 'ok::Improving', 'A−']].map(([s, t, b, v]) => { const [k, l] = b.split('::'); return <Row key={s}><div style={{ flex: 1 }}><div className="strong">{s}</div><div className="small muted row g6"><Av s={16} ini={initials(t)} color="#14936A" />{t}</div></div><B k={k}>{l}</B><b style={{ fontSize: 17, width: 64, textAlign: 'right' }}>{v}</b></Row>; })}
            </Card>
          </div>
          <div className="col">
            <Card title="Guardians" right={<button className="link">+ Add</button>}>
              {cur.g ? <div className="col" style={{ gap: 10 }}>
                <div className="bubble"><div className="row g8"><Av who="parent" s={30} ini={initials(gName)} /><div style={{ flex: 1 }}><b>{gName}</b><div className="small muted">Main contact · uses the app</div></div><B k="ok">Joined</B></div><div className="small" style={{ marginTop: 8 }}>{gName.toLowerCase().replace(' ', '.')}@gmail.com · +91 98480 21177</div></div>
                <div className="bubble row g8"><Av s={30} ini="RK" color="#A33C7A" /><div style={{ flex: 1 }}><b>Rajesh Kumar · father</b><div className="small muted">Email only · hasn’t joined yet</div></div><Btn s onClick={() => toast('Invite sent to Rajesh Kumar')}>Invite</Btn></div>
              </div> : <Note k="b">No guardian linked. Results and attendance alerts can’t be sent.</Note>}
            </Card>
            <Card title="Recent activity" flush>
              {[['bell', 'Attendance alert sent to ' + (gName || 'guardian'), '20 Jan · read in 2 h'], ['file', 'Medical note uploaded for 19 Jan', '21 Jan · with the principal'], ['check', `Maths marks released${isA && S.mark.released ? ': ' + score(S).fin + '%' : ''}`, '22 Jan · Priya Rao'], ['clock', 'Extension approved to Sat 24 Jan', '22 Jan · Quadratics Set 4']].map(([ic, t, s]) => <Row key={t}><I n={ic} s={16} c="var(--warn)" /><div style={{ flex: 1 }}><div className="strong small">{t}</div><div className="small muted">{s}</div></div></Row>)}
            </Card>
          </div>
        </div>
      ) : <Card><div className="empty" style={{ padding: 24 }}><h3>{tab}</h3>{tab === 'Attendance' ? `${cur.a}% this term · ${S.rules.minAtt}% needed. See the day-by-day view in Attendance.` : tab === 'Marks & results' ? 'Term 1: B · 66%. Term 2 results publish on Results Day.' : tab === 'Guardians' ? (cur.g || 'No guardian linked yet.') : tab === 'Documents' ? 'Medical note (19 Jan) · Term 1 report (PDF)' : 'Joined Year 7 in 2023 · moved to 10B in 2026'}</div></Card>}
      {msg !== null && (
        <Drawer title="Message guardian" sub={`${gName} · about ${cur.n}`} onClose={() => setMsg(null)} foot={<><span className="small muted" style={{ flex: 1 }}>Sent in Termly and by email</span><Btn onClick={() => { toast('Draft saved'); setMsg(null); }}>Save draft</Btn><Btn k="p" icon="msg" disabled={!msg.trim()} onClick={() => { up((s) => log(s, 'admin', `Anita messaged ${gName}`, 'About attendance · just now')); toast(`Message sent to ${gName}`); setMsg(null); }}>Send message</Btn></>}>
          <div className="row g8 wrap">{['Attendance below 85%', 'Absence needs a reason', 'General message'].map((t) => <Chip key={t} on={topic === t} onClick={() => setTopic(t)}>{t}</Chip>)}</div>
          <label className="f">Message<textarea className="inp" id="mg-text" style={{ minHeight: 170 }} value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
          <div className="row g8"><CB on label="Copy form tutor" /><span className="small">Copy Priya Rao (form tutor)</span></div>
          <Note>Facts are filled in from the record, so the message is personal and accurate.</Note>
        </Drawer>
      )}
    </>
  );
}

/* ---------- Term & rules (Figma: three rule sections + where they show up + history) ---------- */
export function AdminRules() {
  const { S, up, toast, log } = useApp();
  const [r, setR] = useState({ warnAt: 88, medical: 'Count as present', after: 'Close the assignment', approver: 'Dr. Vikram Nair · Principal', resultsDay: 'Fri 30 Jan 2027 · 08:00', queryDays: 7, ...S.rules });
  const notEl = Math.max(0, Math.round(23 + (Number(r.minAtt) - 85) * 6));
  const history = S.ruleLog || [['Late penalty set to 10%/day', 'Anita Desai · 3 Nov'], ['Results Day moved to 30 Jan', 'Dr. Vikram Nair · 2 Jan'], ['Warning level added at 88%', 'Anita Desai · 15 Jan']];
  const save = () => {
    up((s) => {
      const before = s.rules;
      s.rules = { ...r, minAtt: Number(r.minAtt) || 0, penalty: Number(r.penalty) || 0, maxLate: Number(r.maxLate) || 0 };
      const ch = [];
      if (before.minAtt !== s.rules.minAtt) ch.push(`Minimum attendance set to ${s.rules.minAtt}%`);
      if (before.penalty !== s.rules.penalty) ch.push(`Late penalty set to ${s.rules.penalty}%/day`);
      if (before.maxLate !== s.rules.maxLate) ch.push(`Late work closes after ${s.rules.maxLate} days`);
      s.ruleLog = [...ch.map((t) => [t, 'Anita Desai · just now']), ...history];
      log(s, 'admin', 'Anita updated the school rules', 'Term & rules · just now');
    });
    toast('Rules saved · the whole system now uses them');
  };
  const F = ({ label, k, unit, type = 'number' }) => <label className="mini">{label}<div className="field"><input className="inp" id={'r-' + k} type={type} value={r[k]} onChange={(e) => setR({ ...r, [k]: e.target.value })} />{unit && <span className="unit">{unit}</span>}</div></label>;
  const Sel = ({ label, k, opts }) => <label className="mini">{label}<select className="inp" value={r[k]} onChange={(e) => setR({ ...r, [k]: e.target.value })}>{opts.map((o) => <option key={o}>{o}</option>)}</select></label>;
  const Head = ({ icon, k = 'g', t, s }) => <div className="row g12" style={{ marginBottom: 16 }}><span className="icontile" style={{ width: 36, height: 36, borderRadius: 10, background: k === 'acc' ? 'var(--accs)' : 'var(--gs)', color: k === 'acc' ? 'var(--warn)' : 'var(--g)' }}><I n={icon} s={18} /></span><div><h3>{t}</h3><div className="small muted">{s}</div></div></div>;
  return (
    <>
      <PageHead title="Term & rules" sub="Term 2 · 2026–27 · applies to every class">
        <IconBtn icon="bell" label="Notifications" /><Btn icon="eye" onClick={() => toast(`A student sees: ${r.minAtt}% to sit finals · −${r.penalty}% a day late`)}>Preview as student</Btn><Btn k="p" icon="check" onClick={save}>Save changes</Btn>
      </PageHead>
      <div className="split">
        <div className="col" style={{ gap: 16 }}>
          <section className="card">{Head({ icon: 'checkbox', t: 'Attendance', s: 'The minimum to sit final exams' })}
            <div className="grid g3">{F({ label: 'Minimum to sit finals', k: 'minAtt', unit: '%' })}{F({ label: 'Warn students & parents at', k: 'warnAt', unit: '%' })}{Sel({ label: 'Medical absences', k: 'medical', opts: ['Count as present', 'Count as absent', 'Principal decides'] })}</div>
            <div style={{ marginTop: 14 }}><Note k="b">With this rule, {notEl} students are currently not eligible. They and their parents see this on their home screen.</Note></div>
          </section>
          <section className="card">{Head({ icon: 'clock', t: 'Late work', s: 'Applied automatically, shown before a student submits' })}
            <div className="grid g3">{F({ label: 'Penalty per day', k: 'penalty', unit: '%' })}{F({ label: 'Maximum days late', k: 'maxLate', unit: 'days' })}{Sel({ label: 'After that', k: 'after', opts: ['Close the assignment', 'Teacher decides'] })}</div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(5,minmax(0,1fr))', gap: 8, marginTop: 14 }}>{[0, 1, 2, 3, 4].map((n) => <div key={n} className="crit" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2, background: n > r.maxLate ? 'var(--bads)' : n ? 'var(--accs)' : 'var(--gs)' }}><b style={{ color: n === 0 ? 'var(--ok)' : n > r.maxLate ? 'var(--bad)' : 'var(--warn)' }}>{n > r.maxLate ? 'Closed' : Math.max(0, 100 - n * r.penalty) + '%'}</b><span className="small muted">{n === 0 ? 'On time' : n > r.maxLate ? 'After' : `${n} day${n > 1 ? 's' : ''}`}</span></div>)}</div>
          </section>
          <section className="card">{Head({ icon: 'shield', k: 'acc', t: 'Results approval', s: 'Nothing is published until it’s signed off' })}
            <div className="grid g3">{Sel({ label: 'Approver', k: 'approver', opts: ['Dr. Vikram Nair · Principal'] })}{F({ label: 'Results Day', k: 'resultsDay', type: 'text' })}{F({ label: 'Query window', k: 'queryDays', unit: 'days' })}</div>
            <div className="col" style={{ gap: 12, marginTop: 16 }}>{[['autoPublish', 'Publish automatically on Results Day once approved'], ['changeNeedsPrincipal', 'A changed mark needs the principal’s approval again'], ['notifyParents', 'Notify parents when marks are released']].map(([k, l]) => <div key={k} className="row"><span style={{ flex: 1 }}>{l}</span><SW label={l} on={r[k]} onClick={() => setR({ ...r, [k]: !r[k] })} /></div>)}</div>
          </section>
        </div>
        <div className="col">
          <div className="card dark col" style={{ gap: 10 }}><div className="ov" style={{ color: 'var(--acc)' }}>Where these rules show up</div>{[['user', 'Student & parent home: eligibility meter'], ['clip', 'Assignment page: late policy up front'], ['check', 'Marks: penalty as its own line'], ['lock', 'Principal: publishing locked until approved']].map(([ic, t]) => <div key={t} className="row g8 small"><I n={ic} s={15} c="var(--acc)" />{t}</div>)}</div>
          <Card title="Change history" flush>{history.slice(0, 5).map(([t, s], i) => <Row key={i}><div><div className="strong">{t}</div><div className="small muted">{s}</div></div></Row>)}<Row><span className="small muted row g6"><I n="alert" s={14} />Changes only apply to new assignments.</span></Row></Card>
        </div>
      </div>
    </>
  );
}

/* ---------- supporting sections ---------- */
export function AdminTeachers() {
  const { S, go } = useApp();
  return <SimplePage title="Teachers" sub="38 staff · Term 2 · 2026–27" actions={<Btn k="p" icon="plus">Invite teacher</Btn>}
    stats={[['Teachers', '38'], ['Without classes', String(TEACHERS.filter((t) => !S.forms.some((f) => f.subs.some((x) => x.t === t))).length), 'Assign in Classes', 'warn'], ['Invited, not joined', '3', 'Reminder sent Mon', 'info']]}
    table={{ title: 'All teachers', cols: ['Teacher', 'Classes', 'Status'], rows: TEACHERS.map((t) => { const c = S.forms.flatMap((f) => f.subs.filter((x) => x.t === t).map((x) => f.id + ' ' + x.s)); return [t, c.join(', ') || '—', c.length ? 'ok::Active' : 'warn::No classes']; }), onRow: () => go('admin', 'classes') }} />;
}
export function AdminGuardians() {
  return <SimplePage title="Parents & guardians" sub="Every student needs at least one linked guardian" actions={<Btn k="p" icon="msg">Send invites</Btn>}
    stats={[['Guardians linked', '574'], ['Joined Termly', '92%', 'Up 6% this term', 'ok'], ['Students without a guardian', '4', 'Can’t get results', 'bad']]}
    table={{ title: 'Guardians', cols: ['Student', 'Guardian', 'Status'], rows: STUDENTS.slice(0, 9).map((x) => [x[0] + ' · ' + x[1], x[3] || '—', x[3] ? 'ok::Joined' : 'bad::Missing']) }} />;
}
export function AdminAttendance() {
  return <SimplePage title="Attendance" sub="Whole school · Thursday 22 January"
    stats={[['Today', '94.1%', '36 absent', 'ok'], ['Unexplained absences', '9', 'Parents asked', 'warn'], ['Below 85%', '23', 'Most in Year 10', 'bad']]}
    table={{ title: 'By year group', cols: ['Year', 'Attendance', 'Below 85%', 'Unexplained'], rows: [['Year 7', '95%', '3', '1'], ['Year 8', '93%', '4', '2'], ['Year 9', '92%', '3', '1'], ['Year 10', '89%', 'bad::11', '4'], ['Year 11', '91%', '2', '1']] }} />;
}
export function AdminResults() {
  const { S } = useApp();
  const st = { ready: 'info::With principal', approved: 'ok::Approved', notsub: 'bad::Not submitted', missing: 'warn::Missing marks', returned: 'bad::Returned' };
  return <SimplePage title="Results" sub="Term 2 · Results Day Fri 30 Jan, 08:00" note="Results publish automatically on Results Day once the principal has approved every class."
    stats={[['Classes submitted', `${S.res.filter((r) => !['notsub', 'missing'].includes(r.st)).length} / 16`], ['Checked by admin', String(S.res.filter((r) => r.avg).length), 'Attendance & marks', 'ok'], ['Approved', `${approvedCount(S)} / 16`, S.published ? 'Published' : 'Awaiting sign-off', S.published ? 'ok' : 'info']]}
    table={{ title: 'Year 10 classes', cols: ['Class', 'Teacher', 'Average', 'Status'], rows: S.res.map((r) => [`${r.c} · ${r.s}`, r.t, r.avg ? r.avg + '%' : '—', st[r.st]]) }} />;
}
export { uid };
