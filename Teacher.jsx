import { useState } from 'react';
import { useApp } from './store.jsx';
import { NOW, fmtD, dueOf, lateDaysOf, grade, ptsOf, score, qScore, myClasses, clone, ME, REGISTER } from './data.js';
import { LogoLight, I, B, Btn, IconBtn, Chip, CB, SW, Stat, Card, PageHead, Drawer, Note, Row, Av, Empty, Bar, initials } from './ui.jsx';
import { SimplePage } from './common.jsx';

const classLabel = (S, ids) => ids.map((id) => id).join(', ');

/* ---------- Today ---------- */
export function Today() {
  const { S, up, go, toast, notify } = useApp();
  const [reply, setReply] = useState(null);
  const pendingExt = S.exts.filter((e) => e.st === 'pending');
  const decideExt = (id, ok) => { up((s) => { const e = s.exts.find((x) => x.id === id); e.st = ok ? 'approved' : 'declined'; notify(s, { to: 'student', mobile: true, clock: '9:30', title: ok ? 'Extension approved' : 'Extension declined', body: `${e.asg}${ok ? ' · new date ' + e.ask.split('· ')[1] : ''}`, go: ['student', 'home'] }); }); toast(ok ? 'Extension approved · Aarav notified' : 'Extension declined · Aarav notified'); };
  const actions = [];
  if (!S.asg) actions.push({ ic: 'clip', k: 'g', t: 'Create the Probability assignment for 10B', s: 'Homework · due Wednesday', btns: [['p', 'Create assignment', () => go('teacher', 'create')]] });
  pendingExt.forEach((e) => actions.push({ ic: 'clock', k: 'acc', t: `${e.student} wants ${e.ask.split(' · ')[0].replace('+', '')} more`, s: `${e.asg} · note attached`, btns: [['p', 'Approve', () => decideExt(e.id, true)], ['sec', 'Decline', () => decideExt(e.id, false)]] }));
  if (S.sub && !S.mark.released) actions.push({ ic: 'check', k: 'g', t: 'Long answers ready to mark', s: `Probability · 10B · MCQs auto-marked`, btns: [['sec', 'Start marking', () => go('teacher', 'marking')]] });
  if (S.q && !S.q.reply) actions.push({ ic: 'msg', k: 'info', t: `Aarav asked about ${S.q.qlabel}`, s: '“' + S.q.text.slice(0, 50) + '…”', btns: [['sec', 'Reply', () => setReply(S.q.reply || '')]] });
  const my = S.res.find((r) => r.id === '10B-Mathematics');
  if (S.mark.released && my.st === 'notsub') actions.push({ ic: 'chart', k: 'g', t: 'Submit 10B Mathematics term results', s: 'Dr. Nair is waiting to approve Year 10', btns: [['sec', 'Submit results', () => go('teacher', 'results')]] });
  if (my.st === 'returned') actions.push({ ic: 'flag', k: 'bad', t: 'Dr. Nair returned 10B Mathematics', s: '“' + my.note + '”', btns: [['sec', 'Fix and resubmit', () => go('teacher', 'results')]] });
  if (S.query && S.query.st === 'teacher') actions.push({ ic: 'flag', k: 'info', t: 'Sunita Kumar questioned a result', s: 'Aarav · Mathematics · reply due in 5 school days', btns: [['sec', 'Review', () => go('teacher', 'queries')]] });
  actions.push({ ic: 'alert', k: 'bad', t: '2 students in 10B below 85%', s: 'At risk of missing the final exam', btns: [['sec', 'See students', () => go('teacher', 'myclasses')]] });
  const asgRows = [
    ['Quadratic equations · Set 4', '10B · 12 questions', 'Today, 11:59 pm', 22, 28, 'info::Open'],
    ...(S.asg ? [[S.asg.title, `${classLabel(S, S.asg.cls)} · ${S.asg.qs.length} questions`, `${fmtD(dueOf(S.asg))}, ${S.asg.time}`, S.sub ? 1 : 0, 28, S.mark.released ? 'ok::Marked' : S.sub ? 'warn::1 to mark' : 'info::Open', true]] : []),
    ['Vectors: practice quiz', '11C · 10 questions', 'Fri, 24 Jan', 6, 18, 'info::Open'],
  ];
  return (
    <>
      <PageHead title="Good morning, Priya" sub="Thursday, 22 January · Week 3 of Term 2">
        <div style={{ position: 'relative', width: 220 }}><span style={{ position: 'absolute', left: 12, top: 11 }}><I n="search" s={17} c="var(--i4)" /></span><input className="inp" id="t-search" style={{ paddingLeft: 36, height: 40, fontSize: 14 }} placeholder="Search students, classes…" onKeyDown={(e) => { if (e.key === 'Enter') go('teacher', 'myclasses'); }} /></div>
        <IconBtn icon="bell" label="Notifications" dot={S.notifs.some((n) => n.to === 'teacher' && !n.read)} />
        <Btn k="p" icon="plus" onClick={() => go('teacher', S.asg ? 'assignments' : 'create')}>New assignment</Btn>
      </PageHead>
      <div className="grid g4">
        <Stat label="To mark" icon="check" value={S.sub && !S.mark.released ? 1 : 0} badge={S.sub && !S.mark.released ? (S.sub.late ? '1 submitted late' : 'On time') : 'All caught up'} k={S.sub && !S.mark.released ? 'acc' : 'ok'} />
        <Stat label="Extension requests" icon="clock" value={pendingExt.length} badge={pendingExt.length ? 'Oldest: 1 day ago' : 'None waiting'} k="n" />
        <Stat label="Classes today" icon="cal" value="3" badge="Next: 10B at 08:40" k="ok" />
        <Stat label="Attendance · my classes" icon="checkbox" value="93.1%" badge="2 students below 85%" k="bad" />
      </div>
      <div className="split">
        <div className="col">
          <Card title="Today’s classes" flush link="Timetable" onLink={() => go('teacher', 'myclasses')}>
            {[['08:40', '10B · Mathematics', 'Room 204 · 28 students', S.reg.taken ? 'ok::Register done' : 'acc::Register not taken', !S.reg.taken, 'var(--acc)'], ['10:20', '9A · Mathematics', 'Room 204 · 30 students', 'ok::Register done', false, 'var(--line2)'], ['12:30', '11C · Further Maths', 'Lab 2 · 18 students', 'n::Upcoming', false, 'var(--line2)']].map(([t, c, s, b, btn, bc]) => {
              const [k, l] = b.split('::');
              return <Row key={t}><b style={{ width: 46 }}>{t}</b><span style={{ width: 3, alignSelf: 'stretch', background: bc, borderRadius: 2 }} /><div style={{ flex: 1 }}><div className="strong">{c}</div><div className="small muted">{s}</div></div><B k={k}>{l}</B>{btn && <Btn s icon="checkbox" onClick={() => go('teacher', 'attendance')}>Take attendance</Btn>}</Row>;
            })}
          </Card>
          <Card title="Assignments in progress" flush link="All assignments" onLink={() => go('teacher', 'assignments')}>
            <div className="tscroll"><table><thead><tr><th>Assignment</th><th>Due</th><th>Submitted</th><th>Status</th></tr></thead><tbody>
              {asgRows.map((r) => { const [k, l] = r[5].split('::'); return (
                <tr key={r[0]} className={r[6] ? 'click' : ''} onClick={r[6] ? () => go('teacher', S.sub ? 'marking' : 'assignments') : undefined}><td><div className="strong">{r[0]}</div><div className="small muted">{r[1]}</div></td><td>{r[2]}</td><td><span className="row g8"><span style={{ width: 70 }}><Bar p={(r[3] / r[4]) * 100} /></span><span className="small muted">{r[3]}/{r[4]}</span></span></td><td><B k={k}>{l}</B></td></tr>); })}
            </tbody></table></div>
          </Card>
        </div>
        <Card title="Needs your action" flush count={`${actions.length} items`}>
          {actions.map((a, i) => (
            <Row key={i} style={{ alignItems: 'flex-start' }}>
              <span className="av" style={{ width: 34, height: 34, borderRadius: 9, background: `var(--${a.k === 'g' ? 'gs' : a.k === 'acc' ? 'accs' : a.k === 'info' ? 'infos' : 'bads'})`, color: `var(--${a.k === 'g' ? 'g' : a.k === 'acc' ? 'warn' : a.k === 'info' ? 'info' : 'bad'})` }}><I n={a.ic} s={16} /></span>
              <div style={{ flex: 1 }}><div className="strong">{a.t}</div><div className="small muted">{a.s}</div><div className="row g8" style={{ marginTop: 8 }}>{a.btns.map(([k, l, fn]) => <Btn key={l} k={k} s onClick={fn}>{l}</Btn>)}</div></div>
            </Row>
          ))}
        </Card>
      </div>
      {reply !== null && <ReplyDrawer onClose={() => setReply(null)} />}
    </>
  );
}

function ReplyDrawer({ onClose }) {
  const { S, up, toast, notify } = useApp();
  const q = S.q;
  const [rep, setRep] = useState('');
  return (
    <Drawer title={`Aarav asked about ${q.qlabel}`} sub={`${S.asg.title} · ${q.score}`} av={<Av who="student" s={40} />} onClose={onClose}
      foot={<><span className="small muted" style={{ flex: 1 }}>Only Aarav sees your reply</span><Btn onClick={onClose}>Cancel</Btn><Btn k="p" icon="msg" disabled={!rep.trim()} onClick={() => { up((s) => { s.q.reply = rep; notify(s, { to: 'student', mobile: true, clock: '17:20', title: 'Ms. Rao replied', body: rep.slice(0, 70) + '…', go: ['student', 'review'] }); }); toast('Reply sent to Aarav'); onClose(); }}>Send reply</Btn></>}>
      <div className="bubble"><div className="small muted" style={{ marginBottom: 4 }}>{q.reason}</div>{q.text}</div>
      <div className="crit miss small"><I n="x" s={14} c="var(--bad)" />{q.missed}</div>
      <label className="f">Your reply<textarea className="inp" id="t-reply" placeholder="Type your reply…" value={rep} onChange={(e) => setRep(e.target.value)} /></label>
      <div><Btn k="gh" s icon="spark" onClick={() => setRep('Yes. Saying the second pick depends on the first, because the counter isn’t put back, is its own step in the marking guide. Add that sentence next time for full marks.')}>Suggest a reply</Btn></div>
    </Drawer>
  );
}

/* ---------- Assignments list ---------- */
export function Assignments() {
  const { S, go } = useApp();
  const rows = [
    ...(S.asg ? [{ t: S.asg.title, c: classLabel(S, S.asg.cls), d: `${fmtD(dueOf(S.asg))}, ${S.asg.time}`, n: S.sub ? 1 : 0, of: 28, st: S.mark.released ? 'ok::Marked' : S.sub ? 'warn::1 to mark' : 'info::Open', me: true }] : []),
    { t: 'Quadratic equations · Set 4', c: '10B', d: 'Today, 11:59 pm', n: 22, of: 28, st: 'info::Open' },
    { t: 'Vectors: practice quiz', c: '11C', d: 'Fri, 24 Jan', n: 6, of: 18, st: 'info::Open' },
    { t: 'Simultaneous equations', c: '10A', d: 'Fri, 16 Jan', n: 29, of: 29, st: 'ok::Marked' },
  ];
  return (
    <>
      <PageHead title="Assignments" sub="Everything you’ve set this term">
        <Btn k="p" icon="plus" disabled={!!S.asg} title={S.asg ? 'This demo keeps one new assignment. Use Reset to start over.' : undefined} onClick={() => go('teacher', 'create')}>New assignment</Btn>
      </PageHead>
      {!S.asg && <Note action={<Btn k="p" s onClick={() => go('teacher', 'create')}>Create it</Btn>}><b>Next in the journey:</b> create the Probability assignment for 10B.</Note>}
      <Card flush><div className="tscroll"><table><thead><tr><th>Assignment</th><th>Class</th><th>Due</th><th>Submitted</th><th>Status</th></tr></thead><tbody>
        {rows.map((r) => { const [k, l] = r.st.split('::'); return (
          <tr key={r.t} className={r.me ? 'click sel' : ''} onClick={r.me ? () => go('teacher', 'marking') : undefined}><td className="strong">{r.t}</td><td>{r.c}</td><td>{r.d}</td><td><span className="row g8"><span style={{ width: 70 }}><Bar p={(r.n / r.of) * 100} /></span><span className="small muted">{r.n}/{r.of}</span></span></td><td><B k={k}>{l}</B></td></tr>); })}
      </tbody></table></div></Card>
    </>
  );
}

/* ---------- Create assignment (4 steps) ---------- */
export function Create() {
  const { S, up, go, toast, notify, log } = useApp();
  const d = S.draft;
  const set = (f) => up((s) => f(s.draft));
  const [prev, setPrev] = useState(false);
  const [open, setOpen] = useState('q5');
  const [kOpen, setKOpen] = useState(null);
  const mine = myClasses(S).filter((c) => c.s === 'Mathematics' || c.s === 'Further Maths');
  if (S.asg) return <Empty icon="check" title="Published">This demo keeps one new assignment. <div style={{ marginTop: 12 }}><Btn k="p" onClick={() => go('teacher', 'assignments')}>See assignments</Btn></div></Empty>;
  const steps = ['Details', 'Questions', 'Answer key', 'Due date & rules'];
  const okMine = d.cls.length && d.cls.every((c) => mine.some((m) => m.form === c));
  const ok = [d.title.trim() && okMine, d.qs.length && d.qs.every((q) => q.text.trim()), d.qs.every((q) => (q.type === 'long' ? q.guide.length && q.guide.every((g) => g[0].trim()) : q.opts.every((o) => o.trim()))), !!d.due];
  const total = d.qs.reduce((x, q) => x + ptsOf(q), 0);
  const publish = () => {
    up((s) => {
      s.asg = clone(s.draft);
      notify(s, { to: 'student', mobile: true, clock: '9:12', when: 'Thursday 22 January', title: 'New assignment from Ms. Rao', body: `${d.title} · due ${fmtD(dueOf(d))}, ${d.time}`, go: ['student', 'home'] });
      if (d.notify) notify(s, { to: 'parent', title: 'New assignment for Aarav', body: d.title, go: ['parent', 'work'] });
      log(s, 'teacher', `Priya Rao published ${d.title} to ${d.cls.join(', ')}`, 'Assignments · just now');
    });
    toast(`Published to ${d.cls.join(', ')} · students and parents notified`);
    go('teacher', 'assignments');
  };
  const Preview = () => (
    <Card>
      <div className="row g8 small muted" style={{ marginBottom: 10 }}><I n="eye" s={16} />What students will see</div>
      <div className="bubble col" style={{ gap: 6 }}><B k="g" dot={false}>{d.type} · Maths</B><h3>{d.title || 'Untitled'}</h3><div className="small muted">Ms. Rao · {d.cls.join(', ')}{d.step > 0 ? ` · ${d.qs.length} questions · ${total} pts` : ''}</div>{d.step === 3 ? <><B k={NOW > dueOf(d) ? 'warn' : 'n'}>Due {fmtD(dueOf(d))}, {d.time}</B><span className="small">Late work: −{S.rules.penalty}% per day, up to {S.rules.maxLate} days</span></> : <span className="small">{d.instr.slice(0, 60)}…</span>}</div>
    </Card>
  );
  return (
    <>
      <PageHead crumb={['Assignments', '10B · Mathematics', 'New assignment']} title={d.step === 0 ? 'New assignment' : d.title || 'New assignment'} badge={<B k="n">{d.step === 0 ? 'Draft · not saved yet' : 'Draft · saved 10:42'}</B>}>
        <Btn icon="eye" onClick={() => setPrev(true)}>Preview as student</Btn>
        {d.step < 3 ? <Btn k="p" icon="chev" disabled={!ok[d.step]} onClick={() => set((x) => { x.step++; })}>Continue: {steps[d.step + 1].toLowerCase()}</Btn>
          : <Btn k="p" icon="check" disabled={!ok.every(Boolean)} onClick={publish}>Publish to {d.cls.join(', ')}</Btn>}
      </PageHead>
      <div className="steps">{steps.map((t, i) => <button key={i} className={'stp' + (i === d.step ? ' on' : i < d.step ? ' done' : '')} onClick={() => set((x) => { x.step = i; })}><span className="n">{i < d.step ? <I n="check" s={13} c="#fff" w={2.6} /> : i + 1}</span>{t}</button>)}</div>
      {d.step === 0 && (
        <div className="split">
          <div className="col">
            <Card title="What is it?"><div className="col" style={{ gap: 14 }}>
              <label className="f">Title<input className="inp" id="a-title" value={d.title} onChange={(e) => set((x) => { x.title = e.target.value; })} /></label>
              <div className="grid g2"><label className="f">Subject<select className="inp" value={d.subject} onChange={(e) => set((x) => { x.subject = e.target.value; })}><option>Mathematics</option><option>Further Maths</option></select></label><label className="f">Topic<select className="inp" value={d.topic} onChange={(e) => set((x) => { x.topic = e.target.value; })}>{['Probability · Year 10 unit 4', 'Quadratics · Year 10 unit 3', 'Vectors · Year 11 unit 2'].map((t) => <option key={t}>{t}</option>)}</select></label></div>
              <div className="f">Type<div className="row g8 wrap">{['Homework', 'Classwork', 'Test'].map((t) => <Chip key={t} on={d.type === t} onClick={() => set((x) => { x.type = t; })}>{t}</Chip>)}</div></div>
            </div></Card>
            <Card title="Who is it for?">
              <div className="row g8 wrap">{mine.map((c) => <Chip key={c.id} on={d.cls.includes(c.form)} onClick={() => set((x) => { x.cls = x.cls.includes(c.form) ? x.cls.filter((y) => y !== c.form) : [...x.cls, c.form]; })}>{c.form} · {c.n}{c.form === '10B' ? ' students' : ''}</Chip>)}</div>
              <div className="small muted" style={{ marginTop: 10 }}>Only your own classes are listed. Pick more than one to set the same work to several classes.</div>
              {!mine.some((c) => c.form === '10B') && <div style={{ marginTop: 10 }}><Note k="w">10B isn’t assigned to you yet. Ask the admin to assign it in Classes & subjects.</Note></div>}
            </Card>
            <Card title="Instructions & resources"><div className="col" style={{ gap: 10 }}>
              <label className="f">Instructions for students<textarea className="inp" id="a-instr" value={d.instr} onChange={(e) => set((x) => { x.instr = e.target.value; })} /></label>
              <div className="row g8">{d.file && <div className="crit" style={{ flex: 1 }}><I n="file" s={16} c="var(--g)" /><b className="small" style={{ flex: 1 }}>{d.file}</b><button className="link" aria-label="Remove file" style={{ color: 'var(--i5)' }} onClick={() => set((x) => { x.file = ''; })}><I n="x" s={14} /></button></div>}
                <label className="btn sec" style={{ borderStyle: 'dashed' }}><I n="upload" s={16} />Add a file or link<input type="file" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files[0]; if (f) set((x) => { x.file = `${f.name} · ${(f.size / 1048576).toFixed(1)} MB`; }); }} /></label></div>
            </div></Card>
          </div>
          <div className="col"><Preview /><Card className="dark"><div className="ov" style={{ color: 'var(--acc)', marginBottom: 8 }}>Next</div>{['2 · Add questions (MCQ + long answer)', '3 · Answer key & marking guide', '4 · Due date & late rule'].map((t) => <div key={t} className="small" style={{ padding: '4px 0' }}>{t}</div>)}</Card></div>
        </div>
      )}
      {d.step === 1 && (
        <div className="split">
          <div className="col" style={{ gap: 12 }}>
            {d.qs.map((q, i) => (open === q.id ? (
              <section key={q.id} className="card" style={{ border: '1.5px solid var(--g)' }}>
                <div className="row g8" style={{ marginBottom: 10 }}><B k={q.type === 'mcq' ? 'info' : 'g'} dot={false}>Q{i + 1} · {q.type === 'mcq' ? 'Multiple choice' : 'Long answer'}</B><div className="sp" /><span className="small muted">Points</span><b>{ptsOf(q)}</b><button className="iconbtn" style={{ width: 32, height: 32 }} aria-label={`Delete question ${i + 1}`} onClick={() => { set((x) => { x.qs.splice(i, 1); }); setOpen(null); }}><I n="trash" s={15} /></button></div>
                <textarea className="inp" id={'q-' + q.id} style={{ minHeight: 70 }} placeholder={q.type === 'mcq' ? 'Type the question…' : 'Type the question students will answer…'} value={q.text} onChange={(e) => set((x) => { x.qs[i].text = e.target.value; })} />
                {q.type === 'mcq' ? <div className="grid g2" style={{ marginTop: 10 }}>{q.opts.map((o, j) => <input key={j} className="inp" id={`o-${q.id}-${j}`} aria-label={'Option ' + 'ABCD'[j]} placeholder={'Option ' + 'ABCD'[j]} value={o} onChange={(e) => set((x) => { x.qs[i].opts[j] = e.target.value; })} />)}</div>
                  : <div className="row g8 wrap" style={{ marginTop: 10 }}><span className="ptag"><I n="upload" s={13} />Add image</span><button className={'ptag' + (q.photo ? ' on' : '')} onClick={() => set((x) => { x.qs[i].photo = !x.qs[i].photo; })}><I n="plus" s={13} />Allow photo of working</button><span className="ptag"><I n="clock" s={13} />Suggested time: 8 min</span></div>}
              </section>
            ) : (
              <div key={q.id} className="card flush"><div className="qrow" onClick={() => setOpen(q.id)}><I n="more" s={16} c="var(--i4)" /><B k={q.type === 'mcq' ? 'info' : 'g'} dot={false}>Q{i + 1} · {q.type === 'mcq' ? 'Multiple choice' : 'Long answer'}</B><span style={{ flex: 1 }} className={q.text ? '' : 'muted'}>{q.text || 'Untitled question'}</span><span className="small muted">{ptsOf(q)} pt{ptsOf(q) > 1 ? 's' : ''}</span></div></div>
            )))}
            <div className="addbar"><span className="small muted" style={{ padding: '0 4px' }}>Add question</span>
              <button onClick={() => { const id = 'q' + Math.random().toString(36).slice(2, 6); set((x) => { x.qs.push({ id, type: 'mcq', text: '', opts: ['', '', '', ''], ans: 0, pts: 1 }); }); setOpen(id); }}><I n="check" s={15} c="var(--g)" />Multiple choice</button>
              <button onClick={() => { const id = 'q' + Math.random().toString(36).slice(2, 6); set((x) => { x.qs.push({ id, type: 'long', text: '', guide: [['', 1]] }); }); setOpen(id); }}><I n="file" s={15} c="var(--g)" />Long answer</button>
              <button onClick={() => { const id = 'q' + Math.random().toString(36).slice(2, 6); set((x) => { x.qs.push({ id, type: 'mcq', text: 'A spinner has 5 equal sections, 2 are red. What is P(red)?', opts: ['2/5', '3/5', '1/5', '2/3'], ans: 0, pts: 1 }); }); setOpen(id); toast('Added from the question bank'); }}><I n="book" s={15} c="var(--g)" />From question bank</button>
            </div>
          </div>
          <div className="col">
            <Card title="Structure">
              <div className="row g6 wrap" style={{ marginBottom: 14 }}>{d.qs.map((q, i) => <button key={q.id} className="qn" style={{ width: 36, height: 32, background: open === q.id ? 'var(--g)' : q.type === 'long' ? 'var(--accs)' : 'var(--gs)', color: open === q.id ? '#fff' : q.type === 'long' ? 'var(--warn)' : 'var(--g)', borderColor: 'transparent' }} onClick={() => setOpen(q.id)}>{i + 1}</button>)}</div>
              <div className="kv"><span className="row g8"><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--gs)', display: 'inline-block' }} />{d.qs.filter((q) => q.type === 'mcq').length} multiple choice</span><b>{d.qs.filter((q) => q.type === 'mcq').reduce((x, q) => x + ptsOf(q), 0)} pts</b></div>
              <div className="kv"><span className="row g8"><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--accs)', display: 'inline-block' }} />{d.qs.filter((q) => q.type === 'long').length} long answers</span><b>{d.qs.filter((q) => q.type === 'long').reduce((x, q) => x + ptsOf(q), 0)} pts</b></div>
              <div className="kv" style={{ borderTop: '1px solid var(--line)', marginTop: 6, paddingTop: 10 }}><span>{d.qs.length} questions · about {Math.round(d.qs.filter((q) => q.type === 'mcq').length * 1.5 + d.qs.filter((q) => q.type === 'long').length * 8)} min</span><b>{total} pts</b></div>
            </Card>
            <Note icon="spark">You’ll add correct answers and marking guides in the next step, so you can write questions first without stopping.</Note>
          </div>
        </div>
      )}
      {d.step === 2 && (() => {
        const keyed = (q) => (q.type === 'mcq' ? q.opts.every((o) => o.trim()) && q.ans != null : q.guide.length > 0 && q.guide.every((g) => g[0].trim()));
        const nKeyed = d.qs.filter(keyed).length;
        const auto = d.qs.filter((q) => q.type === 'mcq').reduce((x, q) => x + ptsOf(q), 0);
        const manual = total - auto;
        const openK = kOpen || (d.qs.find((q) => !keyed(q)) || d.qs[0] || {}).id;
        return (
          <div className="split">
            <div className="col" style={{ gap: 12 }}>
              {d.qs.map((q, i) => (openK === q.id || (q.type === 'long' && kOpen == null && q.id === d.qs.find((x) => x.type === 'long').id) ? (
                <section key={q.id} className="card">
                  <div className="row g8" style={{ marginBottom: 10 }}><B k={q.type === 'mcq' ? 'info' : 'g'} dot={false}>Q{i + 1} · {q.type === 'mcq' ? 'Multiple choice' : 'Long answer'}</B><b style={{ flex: 1 }}>{q.text || 'Untitled question'}</b><span className="small muted">{ptsOf(q)} pt{ptsOf(q) > 1 ? 's' : ''}</span></div>
                  {q.type === 'mcq' ? <><div className="small muted" style={{ marginBottom: 10 }}>Tap the correct option. Students are auto-marked against it.</div><div className="grid g2">{q.opts.map((o, j) => <button key={j} className={'opt' + (q.ans === j ? ' on' : '')} onClick={() => set((x) => { x.qs[i].ans = j; })}>{q.ans === j ? <span className="av" style={{ width: 18, height: 18, background: 'var(--g)' }}><I n="check" s={11} c="#fff" w={3} /></span> : <span className="radio" />}<b>{'ABCD'[j]}</b>{o || '—'}<span className="sp" />{q.ans === j && <span className="small strong" style={{ color: 'var(--g)' }}>Correct</span>}</button>)}</div></>
                    : <div className="col" style={{ background: 'var(--bg)', borderRadius: 12, padding: 14, gap: 8 }}>
                        <div className="row"><b className="small" style={{ flex: 1 }}>Marking guide</b><span className="small strong" style={{ color: 'var(--g)' }}>Criteria add up to {ptsOf(q)} pts</span></div>
                        {q.guide.map((g, j) => <div key={j} className="row g8" style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: 10, padding: '4px 6px 4px 10px' }}><I n="more" s={15} c="var(--i4)" /><input className="inp" id={`g-${q.id}-${j}`} aria-label="Criterion" placeholder="What earns points" style={{ border: 0, height: 34, padding: 0, boxShadow: 'none' }} value={g[0]} onChange={(e) => set((x) => { x.qs[i].guide[j][0] = e.target.value; })} /><input className="inp" id={`gp-${q.id}-${j}`} aria-label="Points" type="number" min="0" style={{ width: 64, height: 30, fontSize: 13, textAlign: 'center' }} value={g[1]} onChange={(e) => set((x) => { x.qs[i].guide[j][1] = Number(e.target.value) || 0; })} /><button className="link" aria-label="Remove criterion" style={{ color: 'var(--i4)' }} onClick={() => set((x) => { x.qs[i].guide.splice(j, 1); })}><I n="x" s={14} /></button></div>)}
                        <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => set((x) => { x.qs[i].guide.push(['', 1]); })}><I n="plus" s={14} />Add criterion</button>
                      </div>}
                  {q.type === 'long' && <div className="row g8 small muted" style={{ marginTop: 10 }}><I n="lock" s={13} />Hidden from students until you release marks</div>}
                </section>
              ) : (
                <div key={q.id} className="card flush"><div className="qrow" onClick={() => setKOpen(q.id)}><B k={q.type === 'mcq' ? 'info' : 'g'} dot={false}>Q{i + 1} · {q.type === 'mcq' ? 'Multiple choice' : 'Long answer'}</B><span style={{ flex: 1 }}>{q.text || 'Untitled question'}</span>{keyed(q) ? <B k="ok">{q.type === 'mcq' ? 'Key set' : 'Guide set'}</B> : <B k="acc">Needs a key</B>}<I n="chevDown" s={16} c="var(--i4)" /></div></div>
              )))}
            </div>
            <div className="col">
              <Card title="Answer key">
                <div className="kv"><span>{nKeyed} of {d.qs.length} questions keyed</span><b>{Math.round((nKeyed / Math.max(1, d.qs.length)) * 100)}%</b></div>
                <div style={{ margin: '6px 0 12px' }}><Bar p={(nKeyed / Math.max(1, d.qs.length)) * 100} /></div>
                {d.qs.filter((q) => !keyed(q)).map((q) => <div key={q.id} className="crit" style={{ background: 'var(--accs)', marginBottom: 8 }}><I n="alert" s={15} c="var(--warn)" /><span className="small" style={{ flex: 1 }}>Q{d.qs.indexOf(q) + 1} {q.type === 'mcq' ? 'needs every option filled in' : 'marking guide has no criteria'}</span><button className="link" onClick={() => setKOpen(q.id)}>Fix</button></div>)}
                <div className="small muted">{nKeyed === d.qs.length ? 'Every question has a key. You can continue.' : 'You can’t publish until every question has a key.'}</div>
              </Card>
              <Card title="How it’s marked">
                <div className="row g6" style={{ marginBottom: 12 }}><span style={{ flex: Math.max(auto, 0.01), height: 8, borderRadius: 4, background: 'var(--g)' }} /><span style={{ flex: Math.max(manual, 0.01), height: 8, borderRadius: 4, background: 'var(--acc)' }} /></div>
                <div className="kv"><span className="row g8"><i style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--g)', display: 'inline-block' }} />Auto-marked (MCQ)</span><b>{auto} pts</b></div>
                <div className="kv"><span className="row g8"><i style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--acc)', display: 'inline-block' }} />You mark (long answer)</span><b>{manual} pts</b></div>
                <div className="kv" style={{ borderTop: '1px solid var(--line)', marginTop: 6, paddingTop: 10 }}><span>Total</span><b>{total} pts</b></div>
              </Card>
            </div>
          </div>
        );
      })()}
      {d.step === 3 && (
        <div className="split">
          <div className="col">
            <Card title="Due date"><div className="grid g2"><label className="f">Date<input className="inp" id="a-due" type="date" value={d.due} onChange={(e) => set((x) => { x.due = e.target.value; })} /></label><label className="f">Time<input className="inp" id="a-time" type="time" value={d.time} onChange={(e) => set((x) => { x.time = e.target.value; })} /></label></div><div className="small muted" style={{ marginTop: 10 }}>Students see a countdown from the moment you publish. Today in this demo is Thursday 22 January, so a date before it makes Aarav’s work late and you can see the penalty working.</div></Card>
            <Card title="Late work" right={<B k="acc">School rule</B>}>
              <div className="crit" style={{ background: 'var(--bg)', marginBottom: 12 }}><I n="lock" s={16} c="var(--i5)" /><div><b>−{S.rules.penalty}% per day late, up to {S.rules.maxLate} days. Closed after that.</b><div className="small muted">Set by the school in Term & rules, so it’s the same for every class.</div></div></div>
              <div className="grid" style={{ gridTemplateColumns: 'repeat(5,minmax(0,1fr))', gap: 8 }}>{[0, 1, 2, 3, 4].map((n) => <div key={n} className="card" style={{ padding: 12 }}><div className="strong" style={{ fontSize: 18, color: n === 0 ? 'var(--ok)' : n > S.rules.maxLate ? 'var(--bad)' : 'var(--warn)' }}>{n > S.rules.maxLate ? 'Closed' : Math.max(0, 100 - n * S.rules.penalty) + '%'}</div><div className="small muted">{n === 0 ? 'On time' : n > S.rules.maxLate ? 'After that' : `${n} day${n > 1 ? 's' : ''} late`}</div></div>)}</div>
            </Card>
            <Card flush>{[['ext', 'Allow extension requests', 'Requests come to your inbox. Approving moves the due date for that student only.'], ['release', 'Release marks when I choose', 'Recommended: you check long answers first, then release to the whole class at once.'], ['notify', 'Notify parents', 'Parents get the due date and, later, the released mark.']].map(([k, l, s]) => <Row key={k}><div style={{ flex: 1 }}><div className="strong">{l}</div><div className="small muted">{s}</div></div><SW label={l} on={d[k]} onClick={() => set((x) => { x[k] = !x[k]; })} /></Row>)}</Card>
          </div>
          <div className="col"><Preview /><Card title="Who gets notified" flush><Row><I n="users" s={16} c="var(--i5)" /><span style={{ flex: 1 }}>Students in {d.cls.join(', ')}</span><b>{28}</b></Row><Row><I n="bell" s={16} c="var(--i5)" /><span style={{ flex: 1 }}>Parents & guardians</span><b>{d.notify ? 31 : 0}</b></Row></Card></div>
        </div>
      )}
      {prev && <Drawer title="Preview as student" sub={`Read-only: this is what ${d.cls.join(', ')} will see`} onClose={() => setPrev(false)}>{d.qs.map((q, i) => <Card key={q.id}><B k={q.type === 'mcq' ? 'info' : 'g'} dot={false}>Q{i + 1} · {ptsOf(q)} pts</B><div className="strong" style={{ margin: '8px 0' }}>{q.text || 'Untitled question'}</div>{q.type === 'mcq' ? <div className="col" style={{ gap: 6 }}>{q.opts.map((o, j) => <div key={j} className="opt"><span className="radio" />{o}</div>)}</div> : <div className="inp" style={{ height: 70, color: 'var(--i4)', paddingTop: 10 }}>Students type their answer here…</div>}</Card>)}</Drawer>}
    </>
  );
}

/* ---------- Marking ---------- */
const CLASSMATES = [['Diya Menon', 'On time'], ['Ishaan Rao', 'On time'], ['Kabir Singh', 'Late · 2 days'], ['Meera Iyer', 'Extension'], ['Neha Joshi', 'On time'], ['Rohan Das', 'On time'], ['Sana Ali', 'On time']];
const SNIPPETS = ['Show your working', 'Check units', 'Great notation', 'Say why the events are dependent'];
export function Marking() {
  const { S, up, go, toast, notify, log } = useApp();
  const a = S.asg, sub = S.sub;
  const longs = a ? a.qs.filter((q) => q.type === 'long') : [];
  const [qid, setQid] = useState(longs[0] ? longs[0].id : null);
  const [tab, setTab] = useState('to');
  const [guide, setGuide] = useState(false);
  const [mcqOpen, setMcqOpen] = useState(false);
  if (!a) return <><PageHead title="Marking" sub="Long answers you need to mark" /><Empty icon="clip" title="Nothing to mark yet">Create and publish an assignment first.<div style={{ marginTop: 12 }}><Btn k="p" onClick={() => go('teacher', 'create')}>New assignment</Btn></div></Empty></>;
  const sc = score(S);
  const q = longs.find((x) => x.id === qid) || longs[0];
  const crit = (q && S.mark.crit[q.id]) || [];
  const released = S.mark.released;
  const release = () => {
    up((s) => {
      s.mark.released = true;
      const f = score(s).fin;
      notify(s, { to: 'student', mobile: true, clock: '16:05', when: 'Thursday 22 January', title: `Marks released: ${f}%`, body: `${a.title}. Ms. Rao left feedback.`, go: ['student', 'marks'] });
      if (s.rules.notifyParents) notify(s, { to: 'parent', title: `Aarav’s mark: ${f}%`, body: a.title, go: ['parent', 'work'] });
      log(s, 'teacher', 'Priya Rao released marks to 10B', a.title + ' · just now');
    });
    toast('Marks released to 10B · students and parents notified');
  };
  return (
    <>
      <PageHead crumb={['Marking', '10B · Mathematics']} title={a.title} badge={<B k={released ? 'ok' : 'acc'}>{released ? '20 / 28 marked' : '19 / 28 marked'}</B>}>
        <Btn icon="file" onClick={() => setGuide(true)}>Marking guide</Btn>
        {sub && !released && <Btn k="p" icon="check" onClick={release}>Release marks to 10B</Btn>}
        {released && <B k="ok">Released</B>}
      </PageHead>
      <div className="split mark">
        <Card flush>
          <div style={{ padding: 10 }}><div className="tabs" style={{ width: '100%', display: 'flex' }}><button className={'tab' + (tab === 'to' ? ' on' : '')} style={{ flex: 1 }} onClick={() => setTab('to')}>To mark {sub && !released ? 9 : 8}</button><button className={'tab' + (tab === 'done' ? ' on' : '')} style={{ flex: 1 }} onClick={() => setTab('done')}>Marked {released ? 20 : 19}</button></div></div>
          {((tab === 'to' && !released) || (tab === 'done' && released)) && <Row style={{ background: 'var(--gs)', boxShadow: 'inset 3px 0 0 var(--g)', borderTop: 0 }}><Av who="student" s={30} /><div style={{ flex: 1 }}><div className="strong">Aarav Kumar</div><div className="small" style={{ color: sub && sub.late ? 'var(--warn)' : 'var(--i5)' }}>{sub ? (sub.late ? `Late · ${sub.late} day` : 'On time') : 'Not submitted yet'}</div></div>{released && <b className="small">{sc.fin}%</b>}</Row>}
          {CLASSMATES.map(([n, st]) => <Row key={n}><Av s={30} ini={initials(n)} color="#2B5FD9" /><div style={{ flex: 1 }}><div className="strong">{n}</div><div className="small" style={{ color: st.startsWith('Late') ? 'var(--warn)' : st === 'Extension' ? 'var(--info)' : 'var(--i5)' }}>{st}</div></div></Row>)}
          <div className="small muted" style={{ padding: '10px 20px' }}>Sample classmates · the demo marks Aarav</div>
        </Card>
        {!sub ? <Empty icon="clock" title="Aarav hasn’t submitted yet">Switch to Student to answer and submit the assignment.</Empty> : (
          <div className="col">
            <Card>
              <div className="row"><Av who="student" s={40} /><div style={{ flex: 1 }}><h3>Aarav Kumar</h3><div className="small muted">Submitted {fmtD(NOW)}, 09:10 · due {fmtD(dueOf(a))}</div></div>{sub.late ? <B k="acc">{sub.late} day late</B> : <B k="ok">On time</B>}</div>
              <div className="crit" style={{ marginTop: 12 }}><I n="spark" s={16} c="var(--g)" /><span style={{ flex: 1 }}>MCQs auto-marked from the key: <b>{sc.mcq} / {sc.mcqT}</b></span><button className="link" onClick={() => setMcqOpen(true)}>Review</button></div>
            </Card>
            <div className="row g8">{longs.map((x) => <Chip key={x.id} check={false} on={x.id === q.id} onClick={() => setQid(x.id)}>Q{a.qs.indexOf(x) + 1} · {ptsOf(x)} pts</Chip>)}</div>
            <div className="grid g2">
              <Card><div className="ov" style={{ marginBottom: 8 }}>Student answer</div><div className="small muted" style={{ marginBottom: 10 }}>{q.text}</div><div style={{ whiteSpace: 'pre-wrap' }}>{sub.ans[q.id] || <span className="muted">No answer</span>}</div></Card>
              <Card><div className="ov" style={{ marginBottom: 8 }}>Marking guide</div><div className="col" style={{ gap: 8 }}>{q.guide.map((g, j) => <div key={j} className={'crit' + (crit[j] ? ' on' : '')} style={{ cursor: released ? 'default' : 'pointer' }} onClick={() => !released && up((s) => { const arr = s.mark.crit[q.id] || []; arr[j] = !arr[j]; s.mark.crit[q.id] = arr; })}><CB on={crit[j]} label={g[0]} /><span style={{ flex: 1 }}>{g[0]}</span><b className="small">+{g[1]}</b></div>)}</div></Card>
            </div>
          </div>
        )}
        {sub && (
          <div className="col">
            <Card>
              <div className="row" style={{ alignItems: 'baseline' }}><span className="muted" style={{ flex: 1 }}>Q{a.qs.indexOf(q) + 1} score</span><b style={{ fontFamily: 'var(--h)', fontSize: 30 }}>{qScore(S, q)}</b><span className="muted"> / {ptsOf(q)}</span></div>
              <div style={{ marginTop: 10 }}>{[['MCQ (auto)', `${sc.mcq} / ${sc.mcqT}`], ['Long answers', `${sc.lon} / ${sc.lonT}`], ['Raw score', `${sc.mcq + sc.lon} / ${sc.mcqT + sc.lonT} · ${sc.raw}%`], [`Late penalty · ${sub.late} day`, sc.pen ? `−${sc.pen}%` : 'None']].map(([l, v], i) => <div key={l} className="kv"><span className="muted">{l}</span><b style={{ color: i === 3 && sc.pen ? 'var(--warn)' : '' }}>{v}</b></div>)}</div>
              <div className="crit" style={{ marginTop: 8 }}><b style={{ flex: 1 }}>Final</b><b style={{ fontSize: 18 }}>{sc.fin}%</b></div>
            </Card>
            <Card title="Feedback">
              <textarea className="inp" id={'fb-' + q.id} disabled={released} placeholder="What to do for full marks…" value={S.mark.com[q.id] || ''} onChange={(e) => up((s) => { s.mark.com[q.id] = e.target.value; })} style={{ borderColor: 'var(--g)' }} />
              <div className="row g6 wrap" style={{ marginTop: 10 }}>{SNIPPETS.map((t) => <button key={t} className="chip" disabled={released} onClick={() => up((s) => { s.mark.com[q.id] = ((s.mark.com[q.id] || '') + ' ' + t + '.').trim(); })}>+ {t}</button>)}</div>
              <Btn k="p" icon="chev" className="" style={{ width: '100%', marginTop: 14 }} onClick={() => { const i = longs.indexOf(q); if (i < longs.length - 1) setQid(longs[i + 1].id); else toast('Aarav done · next: Diya Menon (sample)'); }}>Save & next {longs.indexOf(q) < longs.length - 1 ? 'question' : 'student'}</Btn>
            </Card>
          </div>
        )}
      </div>
      {guide && <Drawer title="Marking guide" sub={a.title} onClose={() => setGuide(false)}>{longs.map((x) => <Card key={x.id} title={`Q${a.qs.indexOf(x) + 1} · ${ptsOf(x)} pts`}><div className="small muted" style={{ marginBottom: 8 }}>{x.text}</div>{x.guide.map((g, j) => <div key={j} className="kv"><span>{g[0]}</span><b>+{g[1]}</b></div>)}</Card>)}</Drawer>}
      {mcqOpen && <Drawer title="Multiple choice · auto-marked" sub="Marked from your answer key" onClose={() => setMcqOpen(false)}>{a.qs.filter((x) => x.type === 'mcq').map((x) => { const ok = sub.ans[x.id] === x.ans; return <Row key={x.id} style={{ border: 0, padding: 0 }}><span className="sq" style={{ background: ok ? 'var(--oks)' : 'var(--bads)', color: ok ? 'var(--ok)' : 'var(--bad)' }}><I n={ok ? 'check' : 'x'} s={14} w={2.6} /></span><div style={{ flex: 1 }}><div className="strong small">{x.text}</div><div className="small muted">Aarav: {sub.ans[x.id] != null ? x.opts[sub.ans[x.id]] : 'no answer'} · Key: {x.opts[x.ans]}</div></div></Row>; })}</Drawer>}
    </>
  );
}

/* ---------- Results, queries, extensions, classes, attendance ---------- */
export function TResults() {
  const { S, up, toast, notify, log } = useApp();
  const mine = S.res.filter((r) => r.t === ME);
  const submit = (id) => { up((s) => { const r = s.res.find((x) => x.id === id); r.st = 'ready'; r.avg = r.avg || 66.8; r.note = ''; r.flag = ''; notify(s, { to: 'principal', title: `${r.c} ${r.s} submitted`, body: 'Ready for your approval', go: ['principal', 'approvals'] }); log(s, 'teacher', `Priya Rao submitted ${r.c} ${r.s} results`, 'Term 2 results · just now'); }); toast('Submitted · the admin checks it, then it goes to Dr. Nair'); };
  return (
    <>
      <PageHead title="Term 2 results" sub="Results Day · Friday 30 January, 08:00" />
      <Note icon="shield">Submitted results go to the admin for checks, then to Dr. Nair. Nothing reaches families until the principal approves.</Note>
      <Card flush><div className="tscroll"><table><thead><tr><th>Class</th><th>Average</th><th>Status</th><th /></tr></thead><tbody>
        {mine.map((r) => (
          <tr key={r.id}><td className="strong">{r.c} · {r.s}</td><td>{r.st === 'notsub' ? (S.mark.released && r.c === '10B' ? '66.8% (calculated)' : '—') : r.avg + '%'}</td>
            <td>{r.st === 'notsub' ? <B k="warn">Not submitted</B> : r.st === 'returned' ? <B k="bad">Returned: {r.note}</B> : r.st === 'approved' ? <B k="ok">Approved</B> : <B k="info">With principal</B>}</td>
            <td style={{ textAlign: 'right' }}>{(r.st === 'notsub' || r.st === 'returned') && <Btn k="p" s onClick={() => submit(r.id)}>{r.st === 'returned' ? 'Fix and resubmit' : 'Submit results'}</Btn>}</td></tr>
        ))}
      </tbody></table></div></Card>
    </>
  );
}

export function TQueries() {
  const { S, up, toast, notify } = useApp();
  const q = S.query;
  const [m, setM] = useState(70);
  const [note, setNote] = useState('Agreed. Quadratics Set 3 was handed in on 12 Jan but didn’t sync. Re-including it moves the total from 64% to 70%.');
  if (!q) return <><PageHead title="Result queries" sub="Parents and students can question a published result for 7 days" /><Empty icon="flag" title="No open queries">After Results Day, queries come to you first. You review, the principal approves any change.</Empty></>;
  const stLabel = { teacher: ['acc', 'Needs your review'], principal: ['info', 'With Dr. Nair'], changed: ['ok', 'Changed to ' + S.maths + '%'], kept: ['ok', 'Mark kept'] }[q.st];
  return (
    <>
      <PageHead crumb={['Result queries']} title="Query · Aarav Kumar" sub="Term 2 Mathematics · raised by Sunita Kumar (parent)" badge={<B k={stLabel[0]}>{stLabel[1]}</B>} />
      <div className="split">
        <Card>
          <div className="row" style={{ marginBottom: 12 }}><Av who="parent" /><div style={{ flex: 1 }}><div className="strong">Sunita Kumar · parent</div><div className="small muted">Mathematics · published {q.from}% · {q.reason}</div></div></div>
          <div className="bubble">{q.text}</div>
          {q.evidence && <div className="crit" style={{ marginTop: 10 }}><I n="file" s={16} c="var(--g)" /><b className="small">submission-receipt.pdf</b><span className="small muted">Termly receipt · 12 Jan, 18:40</span></div>}
          {q.st === 'teacher' ? (
            <div className="col" style={{ marginTop: 16, gap: 12 }}>
              <div className="grid g2"><label className="f">Proposed mark (%)<input className="inp" id="tq-mark" type="number" min="0" max="100" value={m} onChange={(e) => setM(e.target.value)} /></label><div className="f">New grade<div className="inp" style={{ display: 'flex', alignItems: 'center' }}>{grade(Number(m))}</div></div></div>
              <label className="f">Your reply<textarea className="inp" id="tq-note" value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <div className="row g8"><Btn onClick={() => { up((s) => { s.query.st = 'kept'; s.query.note = `Ms. Rao checked the work and the mark stays at ${s.maths}%.`; notify(s, { to: 'parent', mobile: true, clock: '15:30', when: 'Monday 2 February', title: 'Your query was answered', body: `Maths mark stays at ${s.maths}%`, go: ['parent', 'results'] }); }); toast('Reply sent · mark kept'); }}>Keep {q.from}%</Btn><div className="sp" /><Btn k="p" icon="msg" onClick={() => { up((s) => { s.query.st = 'principal'; s.query.proposed = Number(m); s.query.note = note; notify(s, { to: 'principal', title: 'Changed mark needs you', body: `Aarav Kumar · Maths ${q.from}% → ${m}%`, go: ['principal', 'queries'] }); }); toast('Sent to Dr. Nair for approval'); }}>Send {m}% to Dr. Nair</Btn></div>
            </div>
          ) : <div className="bubble" style={{ background: 'var(--gs)', marginTop: 12 }}><div className="small muted">Your reply</div>{q.note}</div>}
        </Card>
        <Card title="What happens next">{['You review it', 'Dr. Nair approves any change', 'Sunita is told either way'].map((t, i) => { const done = i === 0 ? q.st !== 'teacher' : ['changed', 'kept'].includes(q.st); return <div key={i} className="row g12" style={{ padding: '6px 0' }}><span className={'gstep' + (done ? ' done' : '')}>{done ? <I n="check" s={13} c="#fff" w={2.6} /> : i + 1}</span>{t}</div>; })}</Card>
      </div>
    </>
  );
}

export function Extensions() {
  const { S, up, toast, notify } = useApp();
  const decide = (id, ok) => { up((s) => { const e = s.exts.find((x) => x.id === id); e.st = ok ? 'approved' : 'declined'; notify(s, { to: 'student', mobile: true, clock: '9:30', title: ok ? 'Extension approved' : 'Extension declined', body: e.asg, go: ['student', 'home'] }); }); toast(ok ? 'Approved · new date for that student only' : 'Declined · the student has been told'); };
  return (
    <>
      <PageHead title="Extension requests" sub="Decide before the due date. Approving moves the date for that student only." />
      {S.exts.map((e) => (
        <Card key={e.id}>
          <div className="row"><Av s={40} ini={initials(e.student)} color="#2B5FD9" /><div style={{ flex: 1 }}><h3>{e.student} · 10B</h3><div className="small muted">{e.asg} · asked {e.when}</div></div>{e.st === 'pending' ? <B k="acc">Waiting</B> : e.st === 'approved' ? <B k="ok">Approved</B> : <B k="bad">Declined</B>}</div>
          <div className="grid g3" style={{ margin: '14px 0' }}><div className="bubble"><div className="small muted">Asked for</div><b>{e.ask}</b></div><div className="bubble"><div className="small muted">Reason</div><b>{e.reason}</b></div><div className="bubble"><div className="small muted">Evidence</div><b>{e.file || 'None'}</b></div></div>
          {e.st === 'pending' && <div className="row g8"><div className="sp" /><Btn onClick={() => decide(e.id, false)}>Decline</Btn><Btn k="p" icon="check" onClick={() => decide(e.id, true)}>Approve · {e.ask.split(' · ')[1] || e.ask}</Btn></div>}
        </Card>
      ))}
      <Note>If you approve, no late penalty applies for that student before the new date.</Note>
    </>
  );
}

export function MyClasses() {
  const { S } = useApp();
  const mine = myClasses(S);
  return <SimplePage title="My classes" sub={`${mine.length} classes · ${mine.reduce((a, c) => a + c.n, 0)} students`}
    stats={[['Classes', String(mine.length)], ['Students', String(mine.reduce((a, c) => a + c.n, 0))], ['At risk for finals', '2', 'Below 85%', 'bad']]}
    table={{ title: 'Classes', cols: ['Class', 'Room', 'Students', 'Lessons / week'], rows: mine.map((c) => [`${c.form} · ${c.s}`, c.room, String(c.n), String(c.w)]) }}
    side={{ title: 'At risk (below 85%)', items: [['Aarav Kumar · 10B', 'Can recover with a medical note', 'bad::82%'], ['Kabir Singh · 10B', 'Medical note sent', 'bad::79%']] }} />;
}

export function TAttendance() {
  const { S, up, toast } = useApp();
  const [abs, setAbs] = useState(S.reg.absent);
  const [late, setLate] = useState(S.reg.late);
  const status = (n) => (abs.includes(n) ? 'a' : late.includes(n) ? 'l' : 'p');
  const setSt = (n, v) => { setAbs(abs.filter((x) => x !== n).concat(v === 'a' ? [n] : [])); setLate(late.filter((x) => x !== n).concat(v === 'l' ? [n] : [])); };
  return (
    <>
      <PageHead crumb={['Attendance']} title="Register · 10B Mathematics" sub="Thursday 22 January · 08:40 · Room 204" badge={S.reg.taken ? <B k="ok">Register done</B> : <B k="acc">Not taken yet</B>}>
        <Btn k="p" icon="check" onClick={() => { up((s) => { s.reg = { taken: true, absent: abs, late }; }); toast(`Register submitted · ${abs.length} absent, ${late.length} late · parents of absent students notified`); }}>Submit register · {REGISTER.length - abs.length} / {REGISTER.length}</Btn>
      </PageHead>
      <div className="grid g3"><Stat label="Present" value={REGISTER.length - abs.length} k="ok" badge="Including late" /><Stat label="Absent" value={abs.length} badge={abs.join(', ') || 'Nobody'} k="bad" /><Stat label="Late" value={late.length} badge={late.join(', ') || 'Nobody'} k="acc" /></div>
      <Card flush>{REGISTER.map((n) => (
        <Row key={n}><Av s={30} ini={initials(n)} color="#2B5FD9" /><b style={{ flex: 1 }}>{n}</b>{[['p', 'Present'], ['l', 'Late'], ['a', 'Absent']].map(([v, l]) => <Chip key={v} check={false} on={status(n) === v} onClick={() => setSt(n, v)}>{l}</Chip>)}</Row>
      ))}</Card>
      <div className="small muted">Showing 10 of 28 students in this demo.</div>
    </>
  );
}
