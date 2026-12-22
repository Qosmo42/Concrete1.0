import { useState, useEffect } from 'react';
import { useApp } from './store.jsx';
import { attPct, eligible, daysToRecover, score, grade, overall, SUBJECTS, approvedCount } from './data.js';
import { I, B, Btn, Chip, CB, Card, PageHead, Drawer, Note, Row, Av, Bar } from './ui.jsx';
import { SimplePage } from './common.jsx';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const ABSENT = ['4-0', '11-0', '7-1', '9-1', '2-2', '5-3', '11-3', '3-4'];
const LATE = ['4-1', '8-2'];
const REASON = { a1: '12-0', a2: '11-2', a3: '10-4' };
const cellClass = (S, w, d) => {
  const k = `${w}-${d}`;
  const a = S.att.abs.find((x) => REASON[x.id] === k);
  if (a) return a.st === 'accepted' ? 'p' : a.st === 'declined' ? 'a' : 'n';
  if (ABSENT.includes(k)) return 'a';
  if (LATE.includes(k)) return 'l';
  return '';
};
const Switcher = () => (
  <div className="tabs"><span className="tab on" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><Av who="student" s={22} />Aarav · 10B</span><span className="tab" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><Av s={22} ini="MK" color="#2B5FD9" />Myra · 7A</span></div>
);

export function ROverview() {
  const { S, go } = useApp();
  const el = eligible(S), sc = score(S);
  const pend = S.att.abs.filter((a) => a.st === 'needs').length;
  return (
    <>
      <PageHead title="How Aarav is doing" sub="10B · Form tutor Ms. Priya Rao"><Switcher /></PageHead>
      {!el ? (
        <Note k="b" action={<Btn icon="msg" onClick={() => go('parent', pend ? 'attendance' : 'messages')}>{pend ? 'Explain absences' : 'Message form tutor'}</Btn>}>
          <b>Aarav’s attendance is below the {S.rules.minAtt}% needed to sit final exams.</b><div className="small">He’s at {attPct(S)}%. {pend ? `${pend} absences still need a reason from you; a doctor’s note can count them as present.` : `If he’s present every day, he’s back above ${S.rules.minAtt}% in ${daysToRecover(S)} school days.`}</div>
        </Note>
      ) : <Note icon="check"><b>Aarav can sit his final exams.</b> Attendance {attPct(S)}% · {S.rules.minAtt}% needed.</Note>}
      <div className="split">
        <div className="col">
          <Card title="Attendance" right={<B k={el ? 'ok' : 'bad'}>{el ? 'Eligible' : 'Not eligible yet'}</B>}>
            <div className="row" style={{ alignItems: 'baseline', gap: 10 }}><span className="bignum" style={{ fontSize: 40, color: el ? 'var(--g)' : 'var(--bad)' }}>{attPct(S)}%</span><span className="muted">of {S.att.days} days · target {S.rules.minAtt}%</span></div>
            <div style={{ margin: '12px 0' }}><Bar p={attPct(S)} c={el ? 'var(--g)' : 'var(--bad)'} mark={S.rules.minAtt} /></div>
            <div className="heat" style={{ gridTemplateColumns: 'repeat(20,minmax(0,1fr))', gap: 5 }}>{[9, 10, 11, 12].flatMap((w) => DAYS.map((d, di) => <i key={w + '-' + di} className={cellClass(S, w, di)} />))}</div>
            <div className="legend" style={{ marginTop: 10 }}><span><i style={{ background: 'var(--gs)' }} />Present</span><span><i style={{ background: '#B83A2E' }} />Absent</span><span><i style={{ background: '#B7791F' }} />Late</span><span className="muted">Last 4 weeks</span></div>
          </Card>
          <Card title="Recent marks" flush link="Work & marks" onLink={() => go('parent', 'work')}>
            {S.mark.released && <Row><div style={{ flex: 1 }}><div className="strong">{S.asg.title}</div><div className="small muted">Mathematics</div></div>{sc.pen ? <B k="acc">Late −{sc.pen}%</B> : null}<b style={{ fontSize: 16 }}>{sc.fin}%</b></Row>}
            {[['Persuasive essay draft', 'English', 'B+'], ['Forces quiz', 'Physics', '9 / 10']].map(([t, s, v]) => <Row key={t}><div style={{ flex: 1 }}><div className="strong">{t}</div><div className="small muted">{s}</div></div><b style={{ fontSize: 16 }}>{v}</b></Row>)}
          </Card>
        </div>
        <div className="col">
          <div className="card dark col" style={{ gap: 12 }}>
            <div className="ov" style={{ color: 'var(--acc)' }}><I n={S.published ? 'check' : 'lock'} s={13} /> Term 2 results</div>
            {S.published ? <><h2 style={{ color: '#fff' }}>Report is out</h2><div className="muted">Approved by the principal · overall {grade(overall(S))} · {overall(S)}%</div><Btn k="light" onClick={() => go('parent', 'results')}>Read the report</Btn></>
              : <><h2 style={{ color: '#fff' }}>Published on Results Day</h2><div className="muted">Friday 30 January · 08:00. You’ll get a notification as soon as the principal has signed off.</div><div className="grid g3" style={{ gap: 8 }}>{[['8', 'days'], ['14', 'hrs'], ['22', 'min']].map(([v, l]) => <div key={l} style={{ background: 'var(--side2)', borderRadius: 10, padding: 10, textAlign: 'center' }}><b style={{ fontSize: 22 }}>{v}</b><div className="small muted">{l}</div></div>)}</div></>}
          </div>
          <Card title="Coming up" flush>{[['Quadratic equations · Set 4', 'Mathematics', 'acc::Due today'], ['Lab report: pendulum', 'Physics', 'n::Fri 24 Jan'], ['Reading log', 'English', 'n::Mon 27 Jan']].map(([t, s, b]) => { const [k, l] = b.split('::'); return <Row key={t}><div style={{ flex: 1 }}><div className="strong">{t}</div><div className="small muted">{s}</div></div><B k={k}>{l}</B></Row>; })}</Card>
        </div>
      </div>
    </>
  );
}

export function RAttendance() {
  const { S, up, toast, notify } = useApp();
  const needs = S.att.abs.filter((a) => a.st === 'needs');
  const [open, setOpen] = useState(needs[0] ? needs[0].id : null);
  const [f, setF] = useState({ reason: 'Illness', note: '', file: '' });
  const el = eligible(S);
  const absent = S.att.days - S.att.present;
  const withReason = 8 + S.att.abs.filter((a) => a.st !== 'needs').length;
  const send = () => {
    const id = open;
    up((s) => { const a = s.att.abs.find((x) => x.id === id); Object.assign(a, { st: 'sent', ...f }); notify(s, { to: 'principal', title: 'Medical note: Aarav Kumar', body: `${a.date} · ${f.reason}`, go: ['principal', 'attendance'] }); });
    toast('Sent to school · the principal decides');
    const next = S.att.abs.find((x) => x.st === 'needs' && x.id !== id);
    setOpen(next ? next.id : null); setF({ reason: 'Illness', note: '', file: '' });
  };
  const cur = S.att.abs.find((a) => a.id === open);
  return (
    <>
      <PageHead title="Attendance" sub={`Term 2 · ${S.att.days} school days so far`}><Switcher /></PageHead>
      <div className="split">
        <div className="col">
          <div className="card" style={{ background: el ? 'var(--gs)' : 'var(--bads)', borderColor: 'transparent' }}>
            <div className="row" style={{ alignItems: 'baseline' }}><span className="bignum" style={{ fontSize: 48, color: el ? 'var(--g)' : 'var(--bad)' }}>{attPct(S)}%</span><span style={{ flex: 1 }}>{el ? 'Above' : 'Below'} the {S.rules.minAtt}% needed to sit final exams</span><B k={el ? 'ok' : 'bad'}>{el ? 'Eligible' : 'Not eligible yet'}</B></div>
            <div style={{ margin: '12px 0' }}><Bar p={attPct(S)} c={el ? 'var(--g)' : 'var(--bad)'} mark={S.rules.minAtt} /></div>
            <div className="small">{S.att.present} present · {absent} absent ({Math.min(absent, withReason)} with a reason) · 2 late. {needs.length ? `${needs.length} absence${needs.length > 1 ? 's' : ''} still need a reason from you.` : 'Every absence has a reason.'}</div>
          </div>
          <Card title="Day by day" right={<span className="small muted">November – January</span>}>
            <div className="heat"><span />{Array.from({ length: 13 }, (_, w) => <span key={w} style={{ textAlign: 'center' }}>W{w + 1}</span>)}
              {DAYS.map((d, di) => [<span key={d}>{d}</span>, ...Array.from({ length: 13 }, (_, w) => <i key={d + w} className={cellClass(S, w, di)} title={`W${w + 1} ${d}`} />)])}</div>
            <div className="legend" style={{ marginTop: 14 }}><span><i style={{ background: 'var(--gs)' }} />Present</span><span><i style={{ background: '#B83A2E' }} />Absent</span><span><i style={{ background: '#B7791F' }} />Late</span><span><i style={{ background: '#fff', border: '1.5px dashed #D9796E' }} />Absent · reason needed</span><span><i style={{ background: '#9FD1B8' }} />Medical note accepted</span></div>
          </Card>
        </div>
        <Card title="Needs a reason" flush count={needs.length} countK="bad">
          {S.att.abs.map((a) => (
            <Row key={a.id} style={{ background: open === a.id ? 'var(--bg)' : '' }}>
              <span className="av" style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--bads)', color: 'var(--bad)' }}><I n="cal" s={15} /></span>
              <div style={{ flex: 1 }}><div className="strong">{a.date}</div><div className="small muted">Full day</div></div>
              {a.st === 'needs' ? <Btn s k={open === a.id ? 'p' : 'sec'} onClick={() => setOpen(a.id)}>Explain</Btn> : a.st === 'sent' ? <B k="info">With the principal</B> : a.st === 'accepted' ? <B k="ok">Counted as present</B> : <B k="bad">Declined</B>}
            </Row>
          ))}
          {cur && cur.st === 'needs' ? (
            <div className="col" style={{ padding: 20, gap: 12, background: 'var(--bg)', borderTop: '1px solid var(--line)' }}>
              <b>Explaining {cur.date}</b>
              <div className="row g8 wrap">{['Illness', 'Family', 'Appointment'].map((r) => <Chip key={r} on={f.reason === r} onClick={() => setF({ ...f, reason: r })}>{r}</Chip>)}</div>
              <textarea className="inp" id="ra-note" style={{ minHeight: 64, background: '#fff' }} placeholder="Add a short note (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
              <label className="opt" style={{ cursor: 'pointer', borderStyle: 'dashed' }}><I n="upload" c="var(--i5)" /><span style={{ flex: 1 }} className="small">{f.file || 'Attach doctor’s note (optional)'}</span><input type="file" style={{ display: 'none' }} onChange={(e) => setF({ ...f, file: e.target.files[0] ? e.target.files[0].name : '' })} /></label>
              <Btn k="p" icon="chev" onClick={send}>Send to school</Btn>
              <div className="small muted">Medical notes go to the principal, who can count the days as present.</div>
            </div>
          ) : <div className="small muted" style={{ padding: 20, borderTop: '1px solid var(--line)' }}>{needs.length ? 'Pick an absence and press Explain.' : 'All absences explained. The principal decides on medical notes.'}</div>}
        </Card>
      </div>
    </>
  );
}

export function RResults() {
  const { S, up, toast, notify } = useApp();
  const [ask, setAsk] = useState(false);
  const [f, setF] = useState({ reason: 'Work marked as missing', text: '', evidence: true });
  const q = S.query;
  if (!S.published) {
    const appr = approvedCount(S);
    return (
      <>
        <PageHead title="Term 2 report" sub="Published on Results Day · Friday 30 January, 08:00"><Switcher /></PageHead>
        <div className="card dark col" style={{ alignItems: 'center', textAlign: 'center', padding: 48, gap: 12 }}>
          <I n="lock" s={30} c="var(--acc)" /><h2 style={{ color: '#fff' }}>Published on Results Day</h2>
          <div className="muted" style={{ maxWidth: 460 }}>Friday 30 January at 08:00, once the principal has approved every class. {appr} of 16 Year 10 classes approved so far.</div>
          <div style={{ width: 320 }}><Bar p={(appr / 16) * 100} c="var(--acc)" /></div>
        </div>
      </>
    );
  }
  const rows = SUBJECTS.map((x, i) => ({ s: x[0], t: x[1], p: i === 0 ? S.maths : x[2], d: x[3] + (i === 0 ? S.maths - 64 : 0), c: x[4] }));
  const send = () => { up((s) => { s.query = { st: 'teacher', from: s.maths, reason: f.reason, text: f.text, evidence: f.evidence }; notify(s, { to: 'teacher', title: 'Sunita Kumar questioned a result', body: 'Aarav · Mathematics', go: ['teacher', 'queries'] }); }); setAsk(false); toast('Sent to Ms. Rao · you’ll be told the outcome'); };
  const qLabel = q && { teacher: 'Ms. Rao is reviewing', principal: 'With the principal', changed: 'Changed to ' + S.maths + '%', kept: 'Answered · mark kept' }[q.st];
  return (
    <>
      <PageHead title="Term 2 report" sub="Published on Results Day · Fri 30 January"><Switcher /></PageHead>
      <div className="card dark row wrap" style={{ gap: 32, padding: 24 }}>
        <div><div className="ov" style={{ color: 'var(--acc)' }}>Overall</div><div className="bignum" style={{ fontSize: 48 }}>{grade(overall(S))} · {overall(S)}%</div></div>
        <div className="row g12"><span className="av" style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--side2)' }}><I n="checkbox" s={17} c="var(--acc)" /></span><div><b>{attPct(S)}% attendance</b><div className="small muted">{eligible(S) ? 'Sat final exams' : 'Below ' + S.rules.minAtt + '%'}</div></div></div>
        <div className="row g12"><span className="av" style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--side2)' }}><I n="shield" s={17} c="var(--acc)" /></span><div><b>Approved 29 Jan</b><div className="small muted">By the principal</div></div></div>
      </div>
      <Card flush><div className="tscroll"><table>
        <thead><tr><th>Subject & teacher</th><th>Grade</th><th>vs Term 1</th><th>Teacher’s comment</th><th /></tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r.s} className={i === 0 && q ? 'sel' : ''}><td><div className="strong">{r.s}</div><div className="small muted">{r.t}</div></td><td><div className="strong" style={{ fontSize: 17 }}>{grade(r.p)}</div><div className="small muted">{r.p}%</div></td><td><B k={r.d >= 0 ? 'ok' : 'acc'} dot={false}>{r.d >= 0 ? '+' : ''}{r.d}</B></td>
            <td className="small" style={{ maxWidth: 300 }}>{r.c}{i === 0 && q && <div className="strong" style={{ color: 'var(--g)', marginTop: 4 }}><I n="flag" s={13} /> {qLabel}</div>}</td>
            <td style={{ textAlign: 'right' }}>{i === 0 && !q && <Btn s icon="flag" onClick={() => setAsk(true)}>Question this</Btn>}</td></tr>
        ))}</tbody>
      </table></div></Card>
      {q && <Card title="Your query · Mathematics" right={<B k={['changed', 'kept'].includes(q.st) ? 'ok' : 'info'}>{qLabel}</B>}>
        {['Ms. Rao reviews it within 5 school days', 'The principal approves any change', 'You’re notified and the report updates'].map((t, i) => { const done = i === 0 ? q.st !== 'teacher' : ['changed', 'kept'].includes(q.st); return <div key={i} className="row g12" style={{ padding: '5px 0' }}><span className={'gstep' + (done ? ' done' : '')}>{done ? <I n="check" s={13} c="#fff" w={2.6} /> : i + 1}</span>{t}</div>; })}
        {q.note && ['changed', 'kept'].includes(q.st) && <div className="bubble small" style={{ marginTop: 10 }}>{q.note}</div>}
      </Card>}
      {ask && (
        <Drawer title="Question a result" sub={`Mathematics · ${grade(S.maths)} · ${S.maths}%`} onClose={() => setAsk(false)}
          foot={<><span className="small muted" style={{ flex: 1 }}>Open until Fri 6 Feb</span><Btn onClick={() => setAsk(false)}>Cancel</Btn><Btn k="p" icon="msg" disabled={!f.text.trim()} onClick={send}>Send to Ms. Rao</Btn></>}>
          <div className="f">What do you think is wrong?<div className="row g8 wrap">{['Work marked as missing', 'Marking error', 'Total added wrongly', 'Something else'].map((r) => <Chip key={r} on={f.reason === r} onClick={() => setF({ ...f, reason: r })}>{r}</Chip>)}</div></div>
          <label className="f">Tell Ms. Rao what looks wrong<textarea className="inp" id="rq-text" placeholder="e.g. Aarav handed in Quadratics Set 3 on 12 Jan, but the report shows it as missing (0/20)." value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></label>
          <div className={'opt' + (f.evidence ? ' on' : '')} onClick={() => setF({ ...f, evidence: !f.evidence })}><CB on={f.evidence} label="Attach Termly receipt" /><I n="file" c="var(--g)" /><div style={{ flex: 1 }}><div className="strong small">submission-receipt.pdf</div><div className="small muted">Termly receipt · 12 Jan, 18:40</div></div></div>
          <div className="card col" style={{ background: 'var(--bg)', gap: 8 }}><div className="ov">What happens next</div>{['Ms. Rao reviews it within 5 school days', 'The principal approves any change', 'You’re notified either way'].map((t) => <div key={t} className="row g8 small"><I n="check" s={15} c="var(--g)" />{t}</div>)}</div>
        </Drawer>
      )}
    </>
  );
}

export function RWork() {
  const { S } = useApp();
  const sc = score(S);
  return <SimplePage title="Work & marks" sub="Aarav · 10B · this term" actions={<Switcher />}
    table={{ title: 'Assignments', cols: ['Assignment', 'Subject', 'Due', 'Result'], rows: [
      ...(S.asg ? [[S.asg.title, 'Mathematics', S.asg.due.slice(8) + ' Jan', S.mark.released ? `${sc.pen ? 'acc' : 'ok'}::${sc.fin}%${sc.pen ? ' · late −' + sc.pen + '%' : ''}` : S.sub ? 'info::Submitted' : 'n::Not started']] : []),
      ['Persuasive essay draft', 'English', '16 Jan', 'ok::B+'], ['Forces quiz', 'Physics', '14 Jan', 'ok::9 / 10'], ['Quadratic equations · Set 4', 'Mathematics', 'Today', 'acc::Due today'], ['Lab report: pendulum', 'Physics', 'Fri 24 Jan', 'n::Not started']] }} />;
}

export function RMessages() {
  const { S, up, toast } = useApp();
  const [txt, setTxt] = useState('');
  useEffect(() => { if (!S.readMsgs) up((s) => { s.readMsgs = true; }); }, []);
  return (
    <>
      <PageHead title="Messages" sub="With Aarav’s teachers and the school office"><Switcher /></PageHead>
      <div className="split">
        <Card title="Ms. Priya Rao · form tutor" flush>
          <div className="col" style={{ padding: 20, gap: 12 }}>
            {S.messages.map((m, i) => <div key={i} className="row" style={{ alignItems: 'flex-start', justifyContent: m.from === 'You' ? 'flex-end' : 'flex-start' }}>{m.from !== 'You' && <Av who="teacher" s={28} />}<div className="bubble" style={{ maxWidth: 420, background: m.from === 'You' ? 'var(--gs)' : 'var(--bg)' }}><div className="small muted">{m.from} · {m.when}</div>{m.text}</div></div>)}
          </div>
          <div className="row" style={{ padding: 16, borderTop: '1px solid var(--line)' }}><input className="inp" id="msg-text" placeholder="Write to Ms. Rao…" value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && txt.trim()) { up((s) => { s.messages.push({ from: 'You', text: txt, when: 'just now' }); }); setTxt(''); toast('Message sent to Ms. Rao'); } }} /><Btn k="p" icon="msg" disabled={!txt.trim()} onClick={() => { up((s) => { s.messages.push({ from: 'You', text: txt, when: 'just now' }); }); setTxt(''); toast('Message sent to Ms. Rao'); }}>Send</Btn></div>
        </Card>
        <Card title="Other conversations" flush>{[['School office', 'Results Day is Fri 30 Jan at 08:00.'], ['Mr. Arjun Mehta · Physics', 'Lab report due Friday.']].map(([t, s]) => <Row key={t}><div style={{ flex: 1 }}><div className="strong">{t}</div><div className="small muted">{s}</div></div></Row>)}</Card>
      </div>
    </>
  );
}

export function RCalendar() {
  return <SimplePage title="Calendar" sub="What’s coming up for Aarav" actions={<Switcher />}
    table={{ title: 'Upcoming', cols: ['Date', 'What', 'Type'], rows: [['Today', 'Quadratic equations · Set 4 (Maths, due 11:59 pm)', 'acc::Due'], ['Fri 24 Jan', 'Lab report: pendulum (Physics)', 'n::Due'], ['Fri 30 Jan', 'Results Day · Term 2 reports at 08:00', 'ok::Results'], ['Mon 2 Feb', 'Term 3 begins', 'info::School'], ['9 – 13 Mar', 'Final exams', 'bad::Exams']] }} />;
}
