import { useState, useEffect } from 'react';
import { useApp } from './store.jsx';
import { NOW, fmtD, dueOf, lateDaysOf, ptsOf, score, qScore, attPct, eligible, daysToRecover, SAMPLE_ANSWERS, clone, uid, SUBJECTS, grade, overall } from './data.js';
import { I, B, Btn, IconBtn, Chip, Stat, Card, PageHead, Drawer, Modal, Note, Row, Av, Empty, Bar } from './ui.jsx';
import { SimplePage } from './common.jsx';

const status = (S) => (!S.asg ? null : S.mark.released ? ['ok', 'Marked'] : S.sub ? ['info', 'Submitted'] : Object.keys(S.draftAns || {}).length ? ['acc', 'In progress'] : ['n', 'Not started']);

export function SHome() {
  const { S, go } = useApp();
  const a = S.asg, st = status(S), el = eligible(S), sc = score(S);
  const answered = a ? a.qs.filter((q) => S.draftAns[q.id] != null && S.draftAns[q.id] !== '').length : 0;
  const late = a ? lateDaysOf(a) : 0;
  const due = [
    ...(a ? [[a.title, 'Maths', S.mark.released ? 'ok::Marked' : S.sub ? 'info::Submitted' : late ? `bad::Late · −${Math.min(100, late * S.rules.penalty)}%` : `acc::Due ${fmtD(dueOf(a))}`, true]] : []),
    ['Quadratic equations · Set 4', 'Maths', 'acc::Today 11:59 pm'], ['Lab report: pendulum', 'Physics', 'n::Fri 24 Jan'], ['Reading log', 'English', 'n::Mon 27 Jan'],
  ];
  return (
    <>
      <PageHead title="Hi, Aarav" sub="Thursday, 22 January · 10B · 3 things due this week"><IconBtn icon="bell" label="Notifications" dot={S.notifs.some((n) => n.to === 'student' && !n.read)} /></PageHead>
      <div className="split wide-r">
        <div className="card" style={{ background: el ? 'var(--gs)' : 'var(--bads)', borderColor: el ? '#CDE7D9' : '#F0C9C3' }}>
          <div className="row"><h3 style={{ flex: 1 }}>Exam eligibility</h3><B k={el ? 'ok' : 'bad'}>{el ? 'Can sit finals' : 'Not eligible yet'}</B></div>
          <div className="row" style={{ alignItems: 'flex-end', margin: '10px 0 12px' }}><span className="bignum" style={{ color: el ? 'var(--g)' : 'var(--bad)' }}>{attPct(S)}%</span><span className="muted" style={{ paddingBottom: 8 }}>attendance this term · {S.rules.minAtt}% needed to sit finals</span></div>
          <Bar p={attPct(S)} c={el ? 'var(--g)' : 'var(--bad)'} mark={S.rules.minAtt} />
          <div className="small" style={{ marginTop: 12 }}>{el ? 'You’re above the line. Keep it up until the finals.' : <>Be in school for the next <b>{daysToRecover(S)} school days</b> to get back above {S.rules.minAtt}%, or ask your parent to explain absences with a doctor’s note.</>}</div>
        </div>
        <div className="card dark col" style={{ gap: 12 }}>
          <div className="ov" style={{ color: 'var(--acc)' }}>Next up</div>
          {a && !S.sub ? (<>
            <h2 style={{ color: '#fff' }}>{a.title}</h2>
            <div className="small muted">Maths · {a.qs.length} questions · due {fmtD(dueOf(a))}, {a.time}</div>
            <div className="grid g2">{late ? <div style={{ background: 'var(--side2)', borderRadius: 10, padding: 10, textAlign: 'center', gridColumn: 'span 2' }}><b style={{ fontSize: 22 }}>{late} day late</b><div className="small muted">−{Math.min(100, late * S.rules.penalty)}% if you submit today</div></div> : [['06', 'hrs'], ['12', 'min']].map(([v, l]) => <div key={l} style={{ background: 'var(--side2)', borderRadius: 10, padding: 10, textAlign: 'center' }}><b style={{ fontSize: 22 }}>{v}</b><div className="small muted">{l}</div></div>)}</div>
            <Btn k="acc" icon="chev" onClick={() => go('student', 'focus')}>{answered ? `Continue · ${answered} of ${a.qs.length} done` : 'Start assignment'}</Btn>
          </>) : a && S.mark.released ? (<>
            <h2 style={{ color: '#fff' }}>New feedback</h2><div className="small muted">{a.title} · {sc.fin}%</div><Btn k="acc" icon="chev" onClick={() => go('student', 'marks')}>See marks & feedback</Btn>
          </>) : (<>
            <h2 style={{ color: '#fff' }}>Quadratic equations · Set 4</h2><div className="small muted">Maths · 12 questions · due today, 11:59 pm</div>
            <div className="small muted">{a ? 'Probability submitted. Ms. Rao will release marks soon.' : 'When Ms. Rao publishes a new assignment you’ll get a notification on your phone.'}</div>
          </>)}
        </div>
      </div>
      <div className="grid g2">
        <Card title="Due this week" flush link="All work" onLink={() => go('student', 'assignments')}>
          {due.map(([t, s, b, me]) => { const [k, l] = b.split('::'); return <Row key={t} onClick={me ? () => go('student', S.mark.released ? 'marks' : S.sub ? 'assignments' : 'focus') : undefined} style={{ cursor: me ? 'pointer' : 'default', background: me ? 'var(--gs)' : '' }}><span className="av" style={{ width: 34, height: 34, borderRadius: 9, background: 'var(--sunk)', color: 'var(--i5)' }}><I n="clip" s={16} /></span><div style={{ flex: 1 }}><div className="strong">{t}</div><div className="small muted">{s}</div></div><B k={k}>{l}</B></Row>; })}
        </Card>
        <Card title="Recent marks" flush link="All marks" onLink={() => go('student', 'results')}>
          {S.mark.released && <Row onClick={() => go('student', 'marks')} style={{ cursor: 'pointer' }}><div style={{ flex: 1 }}><div className="row g8"><b>{a.title}</b>{!S.seenMarks && <B k="g" dot={false}>New</B>}</div><div className="small muted">Maths · feedback from Ms. Rao</div></div>{sc.pen ? <B k="acc">Late −{sc.pen}%</B> : null}<b style={{ fontSize: 16 }}>{sc.fin}%</b></Row>}
          {[['Persuasive essay draft', 'English', 'B+'], ['Forces quiz', 'Physics', '9 / 10']].map(([t, s, v]) => <Row key={t}><div style={{ flex: 1 }}><div className="strong">{t}</div><div className="small muted">{s}</div></div><b style={{ fontSize: 16 }}>{v}</b></Row>)}
        </Card>
      </div>
    </>
  );
}

export function SAssignments() {
  const { S, go } = useApp();
  const a = S.asg, st = status(S);
  return (
    <>
      <PageHead title="Assignments" sub="Your work this term" />
      {!a && <Empty icon="clip" title="Nothing new from Ms. Rao yet">When she publishes the Probability assignment, it appears here and on your phone.</Empty>}
      <Card flush><div className="tscroll"><table><thead><tr><th>Assignment</th><th>Subject</th><th>Due</th><th>Status</th><th /></tr></thead><tbody>
        {a && <tr className="sel"><td className="strong">{a.title}</td><td>Maths · Ms. Rao</td><td>{fmtD(dueOf(a))}, {a.time}</td><td><B k={st[0]}>{st[1]}</B></td><td style={{ textAlign: 'right' }}>{S.mark.released ? <Btn k="p" s onClick={() => go('student', 'marks')}>See marks</Btn> : S.sub ? <span className="small muted">Waiting for marks</span> : <Btn k="p" s onClick={() => go('student', 'focus')}>{st[1] === 'In progress' ? 'Continue' : 'Start'}</Btn>}</td></tr>}
        {[['Quadratic equations · Set 4', 'Maths · Ms. Rao', 'Today, 11:59 pm', 'acc::Not started'], ['Lab report: pendulum', 'Physics · Mr. Mehta', 'Fri 24 Jan', 'n::Not started'], ['Reading log', 'English · Ms. Khan', 'Mon 27 Jan', 'n::Not started']].map((r) => { const [k, l] = r[3].split('::'); return <tr key={r[0]}><td className="strong">{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td><td><B k={k}>{l}</B></td><td /></tr>; })}
      </tbody></table></div></Card>
    </>
  );
}

/* ---------- Focus mode: full screen, no sidebar ---------- */
export function Focus() {
  const { S, up, go, toast, notify, log } = useApp();
  const a = S.asg;
  const [i, setI] = useState(0);
  const [rev, setRev] = useState(false);
  const [saved, setSaved] = useState('Saved');
  const [flag, setFlag] = useState([]);
  if (!a) return <Empty icon="clip" title="Nothing assigned yet">When Ms. Rao publishes the assignment, it appears here.<div style={{ marginTop: 12 }}><Btn onClick={() => go('student', 'home')}>Back to home</Btn></div></Empty>;
  if (S.sub) return <Empty icon="check" title="Submitted">{S.sub.late ? `Submitted ${S.sub.late} day late (−${Math.min(100, S.sub.late * S.rules.penalty)}%). ` : 'Submitted on time. '}{S.mark.released ? 'Your marks are ready.' : 'You’ll get a notification when Ms. Rao releases marks.'}<div style={{ marginTop: 12 }} className="row g8"><span className="sp" /><Btn onClick={() => go('student', 'home')}>Back to home</Btn>{S.mark.released && <Btn k="p" onClick={() => go('student', 'marks')}>See marks</Btn>}<span className="sp" /></div></Empty>;
  const ans = S.draftAns || {};
  const q = a.qs[i];
  const late = lateDaysOf(a), closed = late > S.rules.maxLate, pen = Math.min(100, late * S.rules.penalty);
  const has = (x) => ans[x.id] != null && ans[x.id] !== '';
  const answered = a.qs.filter(has).length;
  const setAns = (v) => { setSaved('Saving…'); up((s) => { s.draftAns[q.id] = v; }); setTimeout(() => setSaved('Saved'), 600); };
  const submit = () => {
    up((s) => { s.sub = { ans: clone(s.draftAns), late, at: NOW.toISOString() }; notify(s, { to: 'teacher', title: `Aarav submitted ${a.title}`, body: late ? late + ' day late' : 'On time', go: ['teacher', 'marking'] }); log(s, 'student', `Aarav Kumar submitted ${a.title}`, late ? `${late} day late · just now` : 'On time · just now'); });
    setRev(false); toast('Submitted · Ms. Rao has been notified');
  };
  const words = (ans[q.id] || '').toString().trim().split(/\s+/).filter(Boolean).length;
  return (
    <div className="col" style={{ padding: '20px 28px', maxWidth: 1440, margin: '0 auto', width: '100%' }}>
      <div className="card row wrap" style={{ padding: '12px 16px' }}>
        <Btn k="gh" s icon="x" onClick={() => go('student', 'home')}>Exit</Btn>
        <div style={{ flex: 1 }}><div className="strong">{a.title}</div><div className="small muted">Maths · Ms. Rao · {a.qs.length} questions · {a.qs.reduce((x, y) => x + ptsOf(y), 0)} pts</div></div>
        {late ? <B k="acc">{closed ? 'Closed' : `Due ${late === 1 ? 'yesterday' : fmtD(dueOf(a))} · −${pen}% if submitted now`}</B> : <B k="n">Due {fmtD(dueOf(a))}, {a.time}</B>}
        <span className="small" style={{ color: 'var(--g)' }} aria-live="polite"><I n="check" s={14} /> {saved}</span>
        <Btn k="p" icon="chev" disabled={closed} onClick={() => setRev(true)}>Review & submit</Btn>
      </div>
      <div className="split three">
        <Card>
          <div className="strong" style={{ marginBottom: 10 }}>Questions</div>
          <div className="qgrid">{a.qs.map((x, j) => <button key={x.id} className={'qn' + (j === i ? ' on' : has(x) ? ' ans' : '')} style={flag.includes(x.id) && j !== i ? { background: 'var(--accs)', borderColor: '#F1D9A6' } : null} aria-label={'Question ' + (j + 1)} onClick={() => setI(j)}>{j + 1}</button>)}</div>
          <div className="legend" style={{ flexDirection: 'column', gap: 6, marginTop: 14 }}><span><i style={{ background: 'var(--gs)' }} />Answered · {answered}</span><span><i style={{ background: 'var(--accs)' }} />Flagged to check · {flag.length}</span><span><i style={{ background: '#fff', border: '1px solid var(--line2)' }} />Not started · {a.qs.length - answered}</span></div>
          <div className="small muted" style={{ marginTop: 14, borderTop: '1px solid var(--line)', paddingTop: 10 }}>Part A · MCQ (Q1–{a.qs.filter((x) => x.type === 'mcq').length})<br />Part B · Long answer</div>
        </Card>
        <Card>
          <div className="row g8"><B k={q.type === 'mcq' ? 'info' : 'g'} dot={false}>Q{i + 1} · {q.type === 'mcq' ? 'Multiple choice' : 'Long answer'} · {ptsOf(q)} pts</B><div className="sp" /><button className="link" style={{ color: flag.includes(q.id) ? 'var(--warn)' : 'var(--i5)' }} onClick={() => setFlag(flag.includes(q.id) ? flag.filter((x) => x !== q.id) : [...flag, q.id])}><I n="flag" s={14} />{flag.includes(q.id) ? 'Flagged' : 'Flag to check later'}</button></div>
          <h2 style={{ margin: '12px 0 16px' }}>{q.text}</h2>
          {q.type === 'mcq' ? <div className="col" style={{ gap: 10 }}>{q.opts.map((o, j) => <button key={j} className={'opt' + (ans[q.id] === j ? ' on' : '')} onClick={() => setAns(j)}><span className="radio" /><b>{'ABCD'[j]}</b> {o}</button>)}</div> : (
            <div style={{ border: '1.5px solid var(--g)', borderRadius: 12, overflow: 'hidden' }}>
              <div className="toolbar"><b>B</b><b><i>I</i></b><b>x²</b><b>√</b><b>÷</b><b>π</b><b>Σ</b><span className="sp" /><span className="small"><I n="upload" s={14} /> Attach working (photo)</span></div>
              <textarea id={'ans-' + q.id} aria-label="Your answer" style={{ width: '100%', minHeight: 240, border: 0, padding: 14, fontSize: 15, lineHeight: 1.6, resize: 'vertical', outline: 'none' }} placeholder="Write your answer here. Show each step of your working." value={ans[q.id] || ''} onChange={(e) => setAns(e.target.value)} />
              <div className="row" style={{ padding: '8px 14px', borderTop: '1px solid var(--line)' }}><span className="small muted">{words} words · {saved === 'Saved' ? 'saved 09:11' : 'saving…'}</span><div className="sp" />{!words && <Btn k="gh" s icon="spark" onClick={() => setAns(SAMPLE_ANSWERS[q.id] || 'My working: …')}>Fill a sample answer (demo)</Btn>}</div>
            </div>
          )}
          <div className="row" style={{ marginTop: 16 }}><Btn icon="left" disabled={i === 0} onClick={() => setI(i - 1)}>Previous</Btn><div className="sp" />{i < a.qs.length - 1 ? <Btn k="p" icon="chev" onClick={() => setI(i + 1)}>Next question</Btn> : <Btn k="p" icon="check" disabled={closed} onClick={() => setRev(true)}>Review & submit</Btn>}</div>
        </Card>
        <div className="col">
          {late > 0 && <div className="card" style={{ background: 'var(--accs)', borderColor: '#F1D9A6' }}><div className="row g8"><I n="clock" c="var(--warn)" /><b>{closed ? 'This is closed' : 'This is now late'}</b></div><div className="small" style={{ marginTop: 6 }}>{closed ? `It closed after ${S.rules.maxLate} days late.` : `Submitting today: −${pen}%. After 11:59 pm tonight: −${Math.min(100, pen + S.rules.penalty)}%. Closes after ${S.rules.maxLate} days.`}</div></div>}
          <Card title="How this question is marked"><div className="small muted">{q.type === 'mcq' ? 'Multiple choice marks itself the moment you submit.' : 'Ms. Rao marks long answers against a guide with points for each step. You’ll see the criteria you met when marks are released.'}</div></Card>
          <Card title="Stuck or unwell?"><div className="small muted" style={{ marginBottom: 10 }}>Ask for more time before the next deadline. Your teacher will see your reason.</div><Btn icon="clock" onClick={() => go('student', 'extension')}>Request extension</Btn></Card>
        </div>
      </div>
      {rev && (
        <Modal onClose={() => setRev(false)}>
          <h2>Review before submitting</h2>
          <div className="col" style={{ gap: 10 }}>
            <div className="kv"><span>Multiple choice</span><b>{a.qs.filter((x) => x.type === 'mcq' && has(x)).length} / {a.qs.filter((x) => x.type === 'mcq').length} answered</b></div>
            <div className="kv"><span>Long answers</span><b>{a.qs.filter((x) => x.type === 'long' && has(x)).length} / {a.qs.filter((x) => x.type === 'long').length} answered</b></div>
            {answered < a.qs.length && <Note k="w">{a.qs.length - answered} unanswered. You can still submit.</Note>}
            {late ? <Note k="w" icon="clock">This will be {late} day{late > 1 ? 's' : ''} late: <b>−{pen}%</b> if you submit now, −{Math.min(100, pen + S.rules.penalty)}% after 11:59 pm tonight.</Note> : <Note icon="check">On time. No penalty.</Note>}
          </div>
          <div className="row g8"><div className="sp" /><Btn onClick={() => setRev(false)}>Keep working</Btn><Btn k="p" icon="check" onClick={submit}>Submit now</Btn></div>
        </Modal>
      )}
    </div>
  );
}

/* ---------- Marks & feedback ---------- */
function AskDrawer({ q, qi, onClose }) {
  const { S, up, toast, notify } = useApp();
  const [reason, setReason] = useState('I don’t understand why');
  const [txt, setTxt] = useState('');
  const c = S.mark.crit[q.id] || [];
  const missed = q.type === 'long' ? q.guide.filter((g, j) => !c[j]).map((g) => g[0]) : [];
  const got = qScore(S, q);
  const send = () => { up((s) => { s.q = { qid: q.id, qlabel: 'Q' + (qi + 1), score: `${got} / ${ptsOf(q)}`, missed: missed.length ? 'Missed: ' + missed.join(', ') : 'Full marks', reason, text: txt, reply: '' }; notify(s, { to: 'teacher', title: `Aarav asked about Q${qi + 1}`, body: txt.slice(0, 60), go: ['teacher', 'today'] }); }); toast('Sent privately to Ms. Rao'); onClose(); };
  return (
    <Drawer title="Ask Ms. Rao" sub="Mathematics · usually replies within a school day" av={<Av who="teacher" s={40} />} onClose={onClose}
      foot={<><span className="small muted" style={{ flex: 1 }}><I n="lock" s={13} /> Only Ms. Rao sees this</span><Btn onClick={onClose}>Cancel</Btn><Btn k="p" icon="msg" disabled={!txt.trim()} onClick={send}>Send question</Btn></>}>
      <div className="bubble col" style={{ gap: 8 }}><div className="row g8"><B k="g" dot={false}>Q{qi + 1} · {q.type === 'mcq' ? 'Multiple choice' : 'Long answer'}</B><div className="sp" /><B k="acc">{got} / {ptsOf(q)}</B></div><div className="small muted">{S.asg.title} · attached automatically</div>{missed.length > 0 && <div className="crit miss small"><I n="x" s={14} c="var(--bad)" />Missed: {missed.join(', ')}</div>}</div>
      <div className="f">What would you like to ask?<div className="row g8 wrap">{['I don’t understand why', 'I think my answer is right', 'How do I improve?'].map((r) => <span key={r} className="chip-wrap"><Chip on={reason === r} check={false} onClick={() => setReason(r)}><span>{r}</span></Chip></span>)}</div></div>
      <label className="f">Your question<textarea className="inp" id="ask-text" placeholder="Type your question for Ms. Rao…" value={txt} onChange={(e) => setTxt(e.target.value)} /></label>
      <div className="opt" style={{ borderStyle: 'dashed' }}><I n="upload" c="var(--i5)" /><span className="small">Attach a photo of your working (optional)</span></div>
      <Note>This is a quick question to your teacher, not a formal result query. To question a term result, you or your parent can do that after Results Day.</Note>
    </Drawer>
  );
}

export function SMarks() {
  const { S, up, go } = useApp();
  const a = S.asg, sc = score(S);
  const [ask, setAsk] = useState(false);
  useEffect(() => { if (S.mark.released && !S.seenMarks) up((s) => { s.seenMarks = true; }); }, [S.mark.released]);
  if (!a || !S.mark.released) return <><PageHead title="Marks & feedback" sub="Marks appear once your teacher releases them" /><Empty icon="clock" title={S.sub ? 'Waiting for Ms. Rao' : 'No marks yet'}>{S.sub ? 'You submitted. You’ll get a notification on your phone when marks are released.' : 'Submit your work first.'}</Empty></>;
  const mcqs = a.qs.filter((q) => q.type === 'mcq'), longs = a.qs.filter((q) => q.type === 'long');
  const firstMissQ = longs.find((q) => qScore(S, q) < ptsOf(q)) || longs[0];
  const missedAll = longs.flatMap((q) => q.guide.filter((g, j) => !(S.mark.crit[q.id] || [])[j]).map((g) => g[0]));
  return (
    <>
      <PageHead crumb={['Assignments', 'Mathematics · Ms. Rao']} title={a.title} badge={<B k="ok">Marked · 22 Jan</B>}><Btn icon="msg" onClick={() => setAsk(true)}>Ask Ms. Rao a question</Btn></PageHead>
      <div className="split">
        <div className="col">
          <Card flush>
            <div className="row wrap" style={{ padding: 20, gap: 28, alignItems: 'center' }}>
              <div><div className="ov">Your mark</div><div className="row" style={{ alignItems: 'flex-end', gap: 4 }}><span className="bignum">{sc.fin}</span><span style={{ fontSize: 24, color: 'var(--i5)', paddingBottom: 6 }}>%</span></div></div>
              <div style={{ flex: 1, borderLeft: '1px solid var(--line)', paddingLeft: 24, minWidth: 260 }}>
                {[['spark', 'Multiple choice (auto-marked)', `${sc.mcq} / ${sc.mcqT}`], ['check', 'Long answers (marked by Ms. Rao)', `${sc.lon} / ${sc.lonT}`], ['chart', 'Score before penalty', `${sc.raw}%`], ['clock', `Late penalty: ${S.sub.late ? `submitted ${S.sub.late} day late` : 'none'}`, sc.pen ? `−${sc.pen}%` : '0%']].map(([ic, l, v], i) => <div key={l} className="kv"><span className="row g8"><I n={ic} s={15} c={i === 3 ? 'var(--warn)' : 'var(--i4)'} />{l}</span><b style={{ color: i === 3 && sc.pen ? 'var(--warn)' : '' }}>{v}</b></div>)}
              </div>
            </div>
            {sc.pen > 0 && <div className="row g8 small" style={{ padding: '10px 20px', background: 'var(--accs)' }}><I n="alert" s={15} c="var(--warn)" />School rule: −{S.rules.penalty}% for each day late, up to {S.rules.maxLate} days. Your work quality was marked at {sc.raw}%.</div>}
          </Card>
          <Card title="Question by question" right={<Btn k="p" s icon="eye" onClick={() => go('student', 'review')}>Review answers</Btn>}>
            <div className="row" style={{ marginBottom: 12 }}><span className="small" style={{ flex: 1 }}>Q1–Q{mcqs.length} · MCQ</span><span className="row g6">{mcqs.map((q) => { const ok = qScore(S, q) === q.pts; return <span key={q.id} className="sq" style={{ background: ok ? 'var(--oks)' : 'var(--bads)', color: ok ? 'var(--ok)' : 'var(--bad)' }}><I n={ok ? 'check' : 'x'} s={13} w={2.6} /></span>; })}</span></div>
            <div className="col" style={{ gap: 10 }}>{longs.map((q) => { const c = S.mark.crit[q.id] || []; const got = qScore(S, q); return (
              <div key={q.id} className="bubble"><div className="row" style={{ marginBottom: 8 }}><b style={{ flex: 1 }}>Q{a.qs.indexOf(q) + 1} · {q.text.split('.')[0].slice(0, 40)}…</b><b style={{ color: got === ptsOf(q) ? 'var(--ok)' : '' }}>{got} / {ptsOf(q)}</b></div>
                <div className="row g6 wrap">{q.guide.map((g, j) => <span key={j} className="badge" style={{ background: c[j] ? '#fff' : 'var(--bads)', color: c[j] ? 'var(--i7)' : 'var(--bad)', border: '1px solid ' + (c[j] ? 'var(--line)' : '#F0C9C3') }}><I n={c[j] ? 'check' : 'x'} s={12} w={2.6} />{g[0]}</span>)}</div></div>); })}</div>
          </Card>
        </div>
        <div className="col">
          <Card title="Feedback from Ms. Rao">{longs.filter((q) => S.mark.com[q.id]).length ? longs.filter((q) => S.mark.com[q.id]).map((q) => <div key={q.id} className="row" style={{ alignItems: 'flex-start', marginBottom: 10 }}><Av who="teacher" s={30} /><div className="bubble" style={{ flex: 1 }}><b className="small">Q{a.qs.indexOf(q) + 1}</b><div>{S.mark.com[q.id]}</div><div className="small muted" style={{ marginTop: 6 }}>22 Jan · 16:05</div></div></div>) : <div className="small muted">No written comments this time.</div>}</Card>
          <Card title="What to work on">{missedAll.length ? missedAll.map((m) => <div key={m} className="row g8" style={{ padding: '4px 0' }}><I n="spark" s={15} c="var(--g)" />{m}</div>) : <div className="small muted">Full marks on the long answers.</div>}</Card>
          <Card title="Class view"><div className="kv"><span className="muted">Class average</span><b>71%</b></div><div className="small muted">Only the average is shown, never other students’ marks.</div></Card>
        </div>
      </div>
      {ask && <AskDrawer q={firstMissQ} qi={a.qs.indexOf(firstMissQ)} onClose={() => setAsk(false)} />}
    </>
  );
}

export function Review() {
  const { S, go } = useApp();
  const a = S.asg;
  const [sel, setSel] = useState(() => { const q = a && a.qs.find((x) => x.type === 'long' && qScore(S, x) < ptsOf(x)); return q ? q.id : a ? a.qs[0].id : null; });
  const [ask, setAsk] = useState(false);
  if (!a || !S.mark.released) return <><PageHead title="Review answers" /><Empty title="Nothing to review yet">Answers can be reviewed once marks are released.</Empty></>;
  const st = (q) => { const g = qScore(S, q), t = ptsOf(q); return g === t ? 'ok' : g ? 'part' : 'bad'; };
  const q = a.qs.find((x) => x.id === sel), qi = a.qs.indexOf(q), c = S.mark.crit[q.id] || [], got = qScore(S, q);
  const counts = { ok: a.qs.filter((x) => st(x) === 'ok').length, part: a.qs.filter((x) => st(x) === 'part').length, bad: a.qs.filter((x) => st(x) === 'bad').length };
  const topics = [...new Set(a.qs.filter((x) => st(x) !== 'ok').map((x) => (x.type === 'mcq' ? (x.id === 'q3' ? 'Dependent vs independent events' : 'Complementary events') : x.id === 'q5' ? 'Dependent vs independent events' : 'Expected value in context')))];
  return (
    <>
      <PageHead crumb={['Assignments', a.title, 'Review answers']} title="Review your answers" badge={<B k="ok">{score(S).fin}% · marked 22 Jan</B>}><Btn icon="left" onClick={() => go('student', 'marks')}>Back to marks</Btn><Btn k="p" icon="msg" onClick={() => setAsk(true)}>Ask Ms. Rao about Q{qi + 1}</Btn></PageHead>
      <div className="split three">
        <Card flush>
          <div className="hd"><b>{a.qs.length} questions</b></div>
          {a.qs.map((x, j) => { const t = st(x); return (
            <button key={x.id} className="lrow" style={{ width: '100%', border: 0, borderTop: j ? '1px solid var(--line)' : 0, background: x.id === sel ? 'var(--gs)' : '#fff', boxShadow: x.id === sel ? 'inset 3px 0 0 var(--g)' : 'none', cursor: 'pointer', textAlign: 'left', padding: '10px 16px' }} onClick={() => setSel(x.id)}>
              <span className="av" style={{ width: 22, height: 22, background: t === 'ok' ? 'var(--oks)' : t === 'bad' ? 'var(--bads)' : 'var(--accs)', color: t === 'ok' ? 'var(--ok)' : t === 'bad' ? 'var(--bad)' : 'var(--warn)' }}>{t === 'part' ? '½' : <I n={t === 'ok' ? 'check' : 'x'} s={12} w={2.6} />}</span>
              <span style={{ flex: 1 }}>Q{j + 1} · {x.type === 'mcq' ? 'multiple choice' : 'long answer'}</span><span className="small muted">{qScore(S, x)}/{ptsOf(x)}</span>
            </button>); })}
        </Card>
        <Card>
          <div className="row g8"><B k={q.type === 'mcq' ? 'info' : 'g'} dot={false}>Q{qi + 1} · {q.type === 'mcq' ? 'Multiple choice' : 'Long answer'}</B><div className="sp" /><B k={got === ptsOf(q) ? 'ok' : got ? 'acc' : 'bad'}>{got} / {ptsOf(q)}{got === ptsOf(q) ? ' · full marks' : got ? ' · nearly there' : ''}</B></div>
          <h3 style={{ margin: '12px 0 16px' }}>{q.text}</h3>
          {q.type === 'mcq' ? (<>
            <div className="grid g2">{q.opts.map((o, j) => <div key={j} className={'opt' + (j === q.ans ? ' right' : j === S.sub.ans[q.id] ? ' wrong' : '')}><b>{'ABCD'[j]}</b> {o}<span className="sp" />{j === q.ans ? <span className="small strong" style={{ color: 'var(--ok)' }}>Correct answer</span> : j === S.sub.ans[q.id] ? <span className="small strong" style={{ color: 'var(--bad)' }}>Your answer</span> : null}</div>)}</div>
            {S.sub.ans[q.id] == null && <div style={{ marginTop: 10 }}><Note k="w">You didn’t answer this one.</Note></div>}
            {q.id === 'q2' && <div className="crit" style={{ marginTop: 12 }}><I n="spark" s={16} c="var(--g)" />Why: P(not A) = 1 − P(A) = 1 − 0.3 = 0.7</div>}
          </>) : (
            <div className="grid g2">
              <div className="bubble"><div className="ov" style={{ marginBottom: 6 }}>Your answer</div><div style={{ whiteSpace: 'pre-wrap' }}>{S.sub.ans[q.id] || 'No answer'}</div>{S.mark.com[q.id] && <div className="row" style={{ alignItems: 'flex-start', background: 'var(--accs)', borderRadius: 10, padding: 10, marginTop: 10 }}><Av who="teacher" s={22} /><span className="small">{S.mark.com[q.id]}</span></div>}</div>
              <div className="col" style={{ gap: 8 }}><div className="ov">Marking guide</div>{q.guide.map((g, j) => <div key={j} className={'crit' + (c[j] ? '' : ' miss')}><I n={c[j] ? 'check' : 'x'} s={15} c={c[j] ? 'var(--ok)' : 'var(--bad)'} /><span style={{ flex: 1 }}>{g[0]}</span><b className="small" style={{ color: c[j] ? 'var(--ok)' : 'var(--bad)' }}>{c[j] ? '+' + g[1] : '0 of ' + g[1]}</b></div>)}</div>
            </div>
          )}
          {S.q && S.q.qid === q.id && <div className="bubble" style={{ background: S.q.reply ? 'var(--gs)' : 'var(--bg)', marginTop: 14 }}><div className="small muted">You asked: {S.q.text}</div>{S.q.reply ? <div style={{ marginTop: 6 }}><b>Ms. Rao:</b> {S.q.reply}</div> : <div className="small" style={{ marginTop: 6 }}>Waiting for Ms. Rao’s reply</div>}</div>}
        </Card>
        <div className="col">
          <Card title="Summary">{[['var(--ok)', 'Right', counts.ok], ['var(--acc)', 'Partly right', counts.part], ['var(--bad)', 'Wrong', counts.bad]].map(([c2, l, v]) => <div key={l} className="kv"><span className="row g8"><i style={{ width: 10, height: 10, borderRadius: '50%', background: c2, display: 'inline-block' }} />{l}</span><b>{v}</b></div>)}</Card>
          <Card title="Topics to revise">{topics.length ? topics.map((t) => <div key={t} className="crit" style={{ marginBottom: 8 }}><I n="book" s={16} c="var(--g)" /><span style={{ flex: 1 }}>{t}</span><I n="chev" s={14} c="var(--i4)" /></div>) : <div className="small muted">Nothing to revise. Great work.</div>}</Card>
          <div className="card dark col" style={{ gap: 10 }}><div className="ov" style={{ color: 'var(--acc)' }}>Not sure why?</div><div>Ask Ms. Rao about any question. She sees exactly which answer you mean.</div><Btn k="light" icon="msg" onClick={() => setAsk(true)}>Ask about Q{qi + 1}</Btn></div>
        </div>
      </div>
      {ask && <AskDrawer q={q} qi={qi} onClose={() => setAsk(false)} />}
    </>
  );
}

export function SAttendance() {
  const { S } = useApp();
  const st = { needs: 'acc::Parent needs to explain', sent: 'info::Reason sent · principal reviewing', accepted: 'ok::Counted as present (medical note)', declined: 'bad::Absent · note declined' };
  return <SimplePage title="Attendance" sub={`Term 2 · ${S.att.days} school days so far`}
    stats={[['This term', attPct(S) + '%', eligible(S) ? 'Can sit finals' : `Below ${S.rules.minAtt}%`, eligible(S) ? 'ok' : 'bad'], ['Needed to sit finals', S.rules.minAtt + '%', 'School rule'], ['Absences', String(S.att.days - S.att.present), `${S.att.abs.filter((x) => x.st === 'needs').length} need a reason from your parent`, 'acc']]}
    table={{ title: 'Recent absences', cols: ['Date', 'Status'], rows: S.att.abs.map((x) => [x.date, st[x.st]]) }} />;
}

export function SResults() {
  const { S } = useApp();
  if (!S.published) return <><PageHead title="Results" sub="Term 2 · Results Day Friday 30 January, 08:00" /><div className="card dark col" style={{ alignItems: 'center', textAlign: 'center', padding: 40, gap: 10 }}><I n="lock" s={28} c="var(--acc)" /><h2 style={{ color: '#fff' }}>Published on Results Day</h2><div className="muted">Friday 30 January at 08:00, after the principal has approved every class.</div></div></>;
  return <SimplePage title="Results" sub="Term 2 report · published Friday 30 January" stats={[['Overall', `${grade(overall(S))} · ${overall(S)}%`, 'Approved by the principal', 'ok'], ['Attendance', attPct(S) + '%', eligible(S) ? 'Sat final exams' : 'Below the rule', eligible(S) ? 'ok' : 'bad'], ['Best subject', 'Hindi · A', '82%']]}
    table={{ title: 'Subjects', cols: ['Subject', 'Grade', 'vs Term 1', 'Comment'], rows: SUBJECTS.map((x, i) => { const p = i === 0 ? S.maths : x[2]; return [x[0], `${grade(p)} · ${p}%`, (x[3] + (i === 0 ? S.maths - 64 : 0) >= 0 ? '+' : '') + (x[3] + (i === 0 ? S.maths - 64 : 0)), x[4]]; }) }} />;
}

export function SExtension() {
  const { S, up, toast, notify } = useApp();
  const opts = [...(S.asg && !S.sub ? [S.asg.title] : []), 'Quadratic equations · Set 4', 'Lab report: pendulum', 'Reading log'];
  const [f, setF] = useState({ asg: opts[0], ask: '+2 days', reason: '', file: '' });
  const mine = S.exts.filter((e) => e.student === 'Aarav Kumar');
  const send = () => { up((s) => { s.exts.unshift({ id: uid(), student: 'Aarav Kumar', asg: f.asg, ask: f.ask, reason: f.reason, file: f.file, st: 'pending', when: 'just now' }); notify(s, { to: 'teacher', title: 'New extension request', body: `Aarav · ${f.asg} · ${f.ask}`, go: ['teacher', 'extensions'] }); }); toast('Sent to Ms. Rao · you’ll be told her decision'); setF({ ...f, reason: '', file: '' }); };
  return (
    <>
      <PageHead title="Request an extension" sub="Ask before the due date · your teacher decides" />
      <div className="split">
        <Card title="Your request"><div className="col" style={{ gap: 14 }}>
          <label className="f">Assignment<select className="inp" value={f.asg} onChange={(e) => setF({ ...f, asg: e.target.value })}>{opts.map((o) => <option key={o}>{o}</option>)}</select></label>
          <div className="f">How much more time?<div className="row g8 wrap">{['+1 day', '+2 days', '+1 week'].map((x) => <Chip key={x} on={f.ask === x} onClick={() => setF({ ...f, ask: x })}>{x}</Chip>)}</div></div>
          <label className="f">Reason<textarea className="inp" id="ex-reason" placeholder="e.g. I was unwell on Monday and Tuesday." value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
          <label className="opt" style={{ cursor: 'pointer', borderStyle: 'dashed' }}><I n="upload" c="var(--i5)" /><span style={{ flex: 1 }}>{f.file || 'Attach a note (optional)'}</span><input type="file" style={{ display: 'none' }} onChange={(e) => setF({ ...f, file: e.target.files[0] ? e.target.files[0].name : '' })} /></label>
          <div className="row"><div className="sp" /><Btn k="p" icon="msg" disabled={!f.reason.trim()} onClick={send}>Send request</Btn></div>
        </div></Card>
        <Card title="Your requests" flush>{mine.map((e) => <Row key={e.id}><div style={{ flex: 1 }}><div className="strong">{e.asg}</div><div className="small muted">{e.ask} · {e.when}</div></div>{e.st === 'pending' ? <B k="acc">Waiting</B> : e.st === 'approved' ? <B k="ok">Approved</B> : <B k="bad">Declined</B>}</Row>)}</Card>
      </div>
      <Note>If Ms. Rao approves, the new date applies to you only and no late penalty is taken before it.</Note>
    </>
  );
}
