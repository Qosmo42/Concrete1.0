import { useState } from 'react';
import { useApp } from './store.jsx';
import { attPct, eligible, approvedCount, r1 } from './data.js';
import { I, B, Btn, IconBtn, Chip, CB, Stat, Card, PageHead, Drawer, Note, Row, Av, Empty, Bar, Spread, Tabs } from './ui.jsx';
import { SimplePage } from './common.jsx';

export function POverview() {
  const { S, go } = useApp();
  const ready = S.res.filter((r) => r.st === 'ready').length, appr = approvedCount(S), notIn = 16 - appr - ready;
  const notes = S.att.abs.filter((a) => a.st === 'sent');
  const dec = [];
  if (ready) dec.push(['shield', 'acc', 'Approve Term 2 results · Year 10', `${ready} of 16 classes ready · ${notIn} not in`, () => go('principal', 'approvals'), 'Review']);
  if (S.query && S.query.st === 'principal') dec.push(['flag', 'info', `Changed mark: Aarav Kumar, Maths`, `Teacher proposes ${S.query.from} → ${S.query.proposed} after a query`, () => go('principal', 'queries'), 'Decide']);
  if (notes.length) dec.push(['cal', 'bad', 'Medical note: Aarav Kumar (10B)', `Would lift attendance ${attPct(S)}% → ${r1(((S.att.present + notes.length) / S.att.days) * 100)}%`, () => go('principal', 'attendance'), 'Review']);
  const openQ = S.query && !['changed', 'kept'].includes(S.query.st) ? 1 : 0;
  return (
    <>
      <PageHead title="Good morning, Dr. Nair" sub={`Thursday 22 January · Week 3 of Term 2 · ${S.published ? 'Results published' : 'Results Day in 8 days'}`}>
        <IconBtn icon="bell" label="Notifications" dot={S.notifs.some((n) => n.to === 'principal' && !n.read)} />
        <Btn icon="file" onClick={() => go('principal', 'reports')}>Download report</Btn>
        <Btn k="p" icon="shield" onClick={() => go('principal', 'approvals')}>Review approvals{ready ? ` · ${ready}` : ''}</Btn>
      </PageHead>
      <div className="grid g4">
        <Stat label="Attendance today" icon="checkbox" value="94.1%" badge="36 absent · 9 unexplained" />
        <Stat label="School average" icon="chart" value="68.4%" badge="+2.1 vs Term 1" k="ok" />
        <Stat label="Below 85% attendance" icon="alert" value="23" badge="Most in Year 10 (11)" k="bad" />
        <Stat label="Open result queries" icon="flag" value={openQ} badge={S.query && S.query.st === 'principal' ? 'Escalated to you' : openQ ? 'With the teacher' : 'None open'} k={S.query && S.query.st === 'principal' ? 'acc' : 'n'} />
      </div>
      <div className="split">
        <div className="col">
          <Card title="Results Day readiness" right={<B k="acc">Fri 30 Jan · 08:00</B>}>
            <div className="col" style={{ gap: 14 }}>{[['Year 7', 14, 14], ['Year 8', 15, 15], ['Year 9', 15, 15], ['Year 10', appr, 16], ['Year 11', 12, 12]].map(([y, a, t]) => (
              <div key={y} className="row"><span style={{ width: 70 }}>{y}</span><div style={{ flex: 1 }}><Bar p={(a / t) * 100} c={a === t ? 'var(--g)' : 'var(--acc)'} /></div><span style={{ width: 130, textAlign: 'right' }}><B k={a === t ? 'ok' : 'acc'}>{a === t ? `${a}/${t} approved` : `${a}/${t} · ${t - a} not in`}</B></span></div>
            ))}</div>
          </Card>
          <Card title="Marking progress by teacher" flush right={<span className="small muted">This week</span>}>
            {[['Priya Rao', 'Maths · 4 classes', S.mark.released ? 100 : 86, ''], ['Arjun Mehta', 'Physics · 3 classes', 52, '2 overdue'], ['Farah Khan', 'English · 4 classes', 94, '']].map(([n, s, p, b]) => (
              <Row key={n}><Av s={32} ini={n.split(' ').map((x) => x[0]).join('')} color="#14936A" /><div style={{ width: 150 }}><div className="strong">{n}</div><div className="small muted">{s}</div></div><div style={{ flex: 1 }}><Bar p={p} c={p < 60 ? 'var(--acc)' : 'var(--g)'} /></div><b style={{ width: 44, textAlign: 'right' }}>{p}%</b><span style={{ width: 90 }}>{b && <B k="acc">{b}</B>}</span></Row>
            ))}
          </Card>
        </div>
        <Card title="Needs your decision" flush count={dec.length}>
          {dec.map(([ic, k, t, s, fn, l], i) => (
            <Row key={i} style={{ alignItems: 'flex-start' }}><span className="av" style={{ width: 34, height: 34, borderRadius: 9, background: `var(--${k === 'acc' ? 'accs' : k + 's'})`, color: `var(--${k === 'acc' ? 'warn' : k})` }}><I n={ic} s={16} /></span><div style={{ flex: 1 }}><div className="strong">{t}</div><div className="small muted">{s}</div><div style={{ marginTop: 8 }}><Btn s onClick={fn}>{l}</Btn></div></div></Row>
          ))}
          {!dec.length && <div className="empty">Nothing waiting for you.</div>}
        </Card>
      </div>
    </>
  );
}

export function Approvals() {
  const { S, up, toast, notify, log } = useApp();
  const [ret, setRet] = useState(false);
  const [pick, setPick] = useState({});
  const ready = S.res.filter((r) => r.st === 'ready'), appr = approvedCount(S);
  const notIn = S.res.filter((r) => ['notsub', 'missing'].includes(r.st));
  const inCount = 16 - notIn.length;
  const avg = r1(S.res.filter((r) => r.avg).reduce((a, r) => a + r.avg, 0) / Math.max(1, S.res.filter((r) => r.avg).length));
  const approve = () => { up((s) => { s.res.forEach((r) => { if (r.st === 'ready') r.st = 'approved'; }); log(s, 'principal', `Dr. Nair approved ${ready.length} classes`, 'Term 2 results · just now'); }); toast(`${ready.length} classes approved`); };
  const remind = () => { up((s) => { s.res.forEach((r) => { if (['notsub', 'missing'].includes(r.st)) { if (r.t === 'Priya Rao') notify(s, { to: 'teacher', title: 'Dr. Nair: please submit 10B Mathematics', body: 'Year 10 results are waiting on your class', go: ['teacher', 'results'] }); else { r.st = 'ready'; r.avg = r.avg || (r.s === 'Physics' ? 67.8 : 64.9); r.flag = ''; } } }); }); toast('Reminders sent · Arjun and Lina submitted (demo)'); };
  const doReturn = () => {
    const picked = Object.entries(pick).filter(([, v]) => v && v.on);
    up((s) => { picked.forEach(([id, v]) => { const r = s.res.find((x) => x.id === id); r.st = 'returned'; r.note = v.reason + (v.note ? ': ' + v.note : ''); if (r.t === 'Priya Rao') notify(s, { to: 'teacher', title: `Dr. Nair returned ${r.c} ${r.s}`, body: r.note, go: ['teacher', 'results'] }); }); });
    setRet(false); setPick({}); toast(`${picked.length} class${picked.length === 1 ? '' : 'es'} returned with notes`);
  };
  const publish = () => { up((s) => { s.published = true; notify(s, { to: 'parent', mobile: true, clock: '8:00', when: 'Friday 30 January', title: 'Aarav’s Term 2 report is out', body: 'Approved by the principal. Tap to read it.', go: ['parent', 'results'] }); notify(s, { to: 'student', mobile: true, clock: '8:00', when: 'Friday 30 January', title: 'Your Term 2 report is out', body: 'Results Day · approved by Dr. Nair', go: ['student', 'results'] }); log(s, 'principal', 'Term 2 results published', 'Results Day · 08:00'); }); toast('Results Day: reports published · families notified'); };
  const step = (t, s, state) => (
    <div className="row g12" style={{ flex: 1, minWidth: 180 }}>
      <span className={'gstep' + (state === 'done' ? ' done' : state === 'now' ? ' now' : '')} style={{ width: 30, height: 30 }}>{state === 'done' ? <I n="check" s={14} c="#fff" w={2.6} /> : state === 'lock' ? <I n="lock" s={14} /> : <I n="shield" s={14} />}</span>
      <div><div className="strong">{t}</div><div className="small muted">{s}</div></div>
    </div>
  );
  const stB = { ready: <B k="ok">Ready</B>, approved: <B k="g">Approved</B>, notsub: <B k="bad">Not submitted</B>, missing: <B k="bad">Not submitted</B> };
  return (
    <>
      <PageHead crumb={['Approvals', 'Term 2 results']} title="Term 2 results · Year 10" badge={<B k={S.published ? 'ok' : appr === 16 ? 'info' : 'acc'}>{S.published ? 'Published' : appr === 16 ? 'Approved · publishes Fri 30 Jan' : 'Awaiting your sign-off'}</B>}>
        {!S.published && <><Btn icon="msg" disabled={!S.res.some((r) => ['ready', 'approved'].includes(r.st))} onClick={() => setRet(true)}>Return with notes</Btn>{ready.length > 0 && <Btn k="p" icon="shield" onClick={approve}>Approve {ready.length} classes</Btn>}</>}
      </PageHead>
      <div className="card row wrap" style={{ gap: 12 }}>
        {step('Teachers submit', `${inCount} of 16 classes in`, inCount === 16 ? 'done' : 'done')}
        {step('Admin compiles', 'Checked 27 Jan', 'done')}
        {step('You approve', appr === 16 ? '16 of 16 approved' : `${ready.length} classes waiting`, appr === 16 ? 'done' : 'now')}
        {step('Publishes', 'Fri 30 Jan · 08:00', S.published ? 'done' : 'lock')}
      </div>
      <div className="grid g4">
        <Stat label="Classes ready" value={`${16 - notIn.length - S.res.filter((r) => r.st === 'returned').length} / 16`} badge={notIn.length ? `${notIn.length} not submitted` : 'All in'} k={notIn.length ? 'acc' : 'ok'} />
        <Stat label="Year average" value={avg + '%'} badge="+2.1 vs Term 1" k="ok" />
        <Stat label="Not eligible for finals" value="9" badge={`Attendance below ${S.rules.minAtt}%`} k="bad" />
        <Stat label="Open result queries" value={S.query && !['changed', 'kept'].includes(S.query.st) ? 1 : 0} badge="Term 1 · all closed" />
      </div>
      {appr === 16 && !S.published && <Note action={<Btn k="p" icon="chev" onClick={publish}>Skip to Results Day (demo)</Btn>}><b>All 16 classes approved.</b> Results publish automatically on Friday 30 January at 08:00, and families are notified.</Note>}
      <Card flush>
        <div className="tscroll"><table>
          <thead><tr><th>Class & subject</th><th>Teacher</th><th>Submitted</th><th>Average</th><th>Grade spread</th><th>Flags</th><th>Status</th></tr></thead>
          <tbody>{S.res.map((r) => (
            <tr key={r.id}><td className="strong">{r.c} · {r.s}</td><td>{r.t}</td><td>{r.avg ? (r.id === '10B-Mathematics' ? '22 Jan' : '27 Jan') : '—'}</td><td>{r.avg ? <b>{r.avg}%</b> : '—'}</td><td><Spread avg={r.avg} /></td>
              <td>{r.flag ? <B k={r.flag.includes('changed') ? 'info' : r.flag.includes('Missing') ? 'acc' : 'bad'}>{r.flag}</B> : <span className="muted">—</span>}</td>
              <td>{r.st === 'returned' ? <span className="row g6"><B k="bad">Returned</B>{r.t !== 'Priya Rao' && <button className="link" onClick={() => up((s) => { const x = s.res.find((y) => y.id === r.id); x.st = 'ready'; x.flag = ''; })}>Simulate fix</button>}</span> : stB[r.st]}</td></tr>
          ))}</tbody>
        </table></div>
        {notIn.length > 0 && <div className="row" style={{ padding: '12px 20px', background: 'var(--accs)', borderTop: '1px solid var(--line)' }}><I n="lock" c="var(--warn)" /><span className="small" style={{ flex: 1 }}>Results stay locked until all 16 classes are approved. You can approve the {ready.length} ready classes now; the rest will come back to you.</span><Btn s icon="bell" onClick={remind}>Remind {notIn.length} teachers</Btn></div>}
      </Card>
      {ret && (
        <Drawer title="Return with notes" sub="Term 2 results · Year 10" onClose={() => setRet(false)}
          foot={<><span className="small muted" style={{ flex: 1 }}>Teachers get your notes</span><Btn onClick={() => setRet(false)}>Cancel</Btn><Btn k="p" icon="msg" disabled={!Object.values(pick).some((v) => v && v.on)} onClick={doReturn}>Return {Object.values(pick).filter((v) => v && v.on).length} classes</Btn></>}>
          <Note>Nothing is rejected. Only the classes you pick go back to their teacher with your note. Everything else stays as it is.</Note>
          <div className="row"><b style={{ flex: 1 }}>Which classes need another look?</b><span className="small strong" style={{ color: 'var(--g)' }}>{Object.values(pick).filter((v) => v && v.on).length} selected</span></div>
          {S.res.filter((r) => ['ready', 'approved'].includes(r.st)).map((r) => { const v = pick[r.id] || {}; return (
            <div key={r.id} className="card col" style={{ padding: 12, gap: 10, borderColor: v.on ? 'var(--g)' : '', borderWidth: v.on ? 1.5 : 1 }}>
              <div className="row g12" style={{ cursor: 'pointer' }} onClick={() => setPick({ ...pick, [r.id]: { reason: 'Check eligibility', note: '', ...v, on: !v.on } })}><CB on={v.on} label={`${r.c} ${r.s}`} /><div style={{ flex: 1 }}><div className="strong">{r.c} · {r.s}</div><div className="small muted">{r.t}</div></div>{r.flag ? <B k={r.flag.includes('changed') ? 'info' : 'bad'}>{r.flag}</B> : <B k="ok">Ready</B>}</div>
              {v.on && <><div className="row g6 wrap">{['Check eligibility', 'Explain a change', 'Missing marks', 'Grade spread looks off'].map((x) => <span key={x} className="dkchip"><button className={'chip dk' + (v.reason === x ? ' on' : '')} onClick={() => setPick({ ...pick, [r.id]: { ...v, reason: x } })}>{x}</button></span>)}</div><textarea className="inp" id={'rn-' + r.id} style={{ minHeight: 60 }} placeholder="Add a short note for the teacher…" value={v.note} onChange={(e) => setPick({ ...pick, [r.id]: { ...v, note: e.target.value } })} /></>}
            </div>); })}
          <div className="row"><b style={{ flex: 1 }}>Send back by<div className="small muted" style={{ fontWeight: 400 }}>Results Day stays Fri 30 Jan, 08:00</div></b><span className="inp" style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8 }}><I n="cal" s={16} />Thu 29 Jan, 12:00</span></div>
        </Drawer>
      )}
    </>
  );
}

export function PAttendance() {
  const { S, up, toast } = useApp();
  const sent = S.att.abs.filter((a) => a.st === 'sent');
  const decide = (id, ok) => { up((s) => { const a = s.att.abs.find((x) => x.id === id); a.st = ok ? 'accepted' : 'declined'; if (ok) s.att.present += 1; }); toast(ok ? 'Note accepted · day counted as present' : 'Note declined'); };
  return (
    <>
      <PageHead title="Attendance" sub="Exam eligibility and medical notes" />
      <div className="grid g3"><Stat label="Aarav Kumar · 10B" value={attPct(S) + '%'} badge={eligible(S) ? 'Can sit finals' : 'Not eligible yet'} k={eligible(S) ? 'ok' : 'bad'} /><Stat label="Medical notes waiting" value={sent.length} badge={sent.length ? 'Needs your decision' : 'All decided'} k={sent.length ? 'acc' : 'ok'} /><Stat label="Rule" value={S.rules.minAtt + '%'} badge="To sit final exams" /></div>
      {!sent.length ? <Empty icon="cal" title="No notes waiting">When a parent explains an absence as illness or an appointment, it comes here. Accepting it counts the day as present.</Empty> : (
        <Card title="From Sunita Kumar (parent)" flush>
          {sent.map((a) => <Row key={a.id}><div style={{ flex: 1 }}><div className="strong">{a.date} · {a.reason}</div><div className="small muted">{a.note || 'No note'}{a.file ? ' · ' + a.file : ''}</div></div><Btn s k="dan" onClick={() => decide(a.id, false)}>Decline</Btn><Btn s k="p" icon="check" onClick={() => decide(a.id, true)}>Accept</Btn></Row>)}
          <Row><span className="small muted">If all accepted: {r1(((S.att.present + sent.length) / S.att.days) * 100)}% → {((S.att.present + sent.length) / S.att.days) * 100 >= S.rules.minAtt ? 'eligible for finals' : `still below ${S.rules.minAtt}%`}</span></Row>
        </Card>
      )}
    </>
  );
}

export function PQueries() {
  const { S, up, toast, notify } = useApp();
  const [tab, setTab] = useState('needs');
  const q = S.query;
  const needs = q && q.st === 'principal';
  const decide = (ok) => { up((s) => { s.query.st = ok ? 'changed' : 'kept'; if (ok) s.maths = s.query.proposed; notify(s, { to: 'parent', mobile: true, clock: '11:05', when: 'Tuesday 3 February', title: ok ? 'Aarav’s Maths result was updated' : 'Your query was answered', body: ok ? `Mathematics: ${q.from}% → ${s.query.proposed}% · approved by the principal` : `Mark stays at ${q.from}%`, go: ['parent', 'results'] }); }); toast(ok ? 'Change approved · report updated, family notified' : 'Mark kept · family notified'); };
  const resolved = [['Riya Shah', 'Maths · 61 → 66'], ['Zoya Mirza', 'English · kept at B'], ['Dev Patel', 'Physics · 58 → 60']];
  return (
    <>
      <PageHead title="Result queries" sub="Changes to published marks need your approval"><IconBtn icon="bell" label="Notifications" /></PageHead>
      <div className="split left" style={{ gridTemplateColumns: '300px minmax(0,1fr)' }}>
        <Card flush>
          <div style={{ padding: 10 }}><div className="tabs" style={{ display: 'flex', width: '100%' }}><button className={'tab' + (tab === 'needs' ? ' on' : '')} style={{ flex: 1 }} onClick={() => setTab('needs')}>Needs you · {needs ? 1 : 0}</button><button className={'tab' + (tab === 'done' ? ' on' : '')} style={{ flex: 1 }} onClick={() => setTab('done')}>Resolved · {3 + (q && ['changed', 'kept'].includes(q.st) ? 1 : 0)}</button></div></div>
          {tab === 'needs' && (q && q.st !== 'changed' && q.st !== 'kept' ? <Row style={{ background: needs ? 'var(--gs)' : '', boxShadow: needs ? 'inset 3px 0 0 var(--g)' : 'none', borderTop: 0 }}><Av who="student" s={32} /><div style={{ flex: 1 }}><div className="strong">Aarav Kumar</div><div className="small muted">Maths · {q.from}{q.proposed ? ' → ' + q.proposed : ''}</div></div>{needs ? <B k="acc">Needs you</B> : <B k="info">Teacher reviewing</B>}</Row> : <div className="empty small">Nothing needs you.</div>)}
          {tab === 'done' && <>{q && ['changed', 'kept'].includes(q.st) && <Row style={{ borderTop: 0 }}><Av who="student" s={32} /><div style={{ flex: 1 }}><div className="strong">Aarav Kumar</div><div className="small muted">Maths · {q.st === 'changed' ? `${q.from} → ${S.maths}` : 'kept'}</div></div><B k="n">Resolved</B></Row>}{resolved.map(([n, s]) => <Row key={n}><Av s={32} ini={n.split(' ').map((x) => x[0]).join('')} color="#2B5FD9" /><div style={{ flex: 1 }}><div className="strong">{n}</div><div className="small muted">{s}</div></div><B k="n">Resolved</B></Row>)}</>}
        </Card>
        {!q || q.st === 'teacher' ? <Empty icon="flag" title="Nothing for you yet">{q ? 'Ms. Rao is reviewing Sunita Kumar’s query. If she proposes a change, it comes to you.' : 'Queries reach you only when a teacher proposes changing a published mark.'}</Empty> : (
          <div className="col">
            <Card><div className="row"><Av who="student" s={40} /><div style={{ flex: 1 }}><h3>Aarav Kumar · 10B · Term 2 Mathematics</h3><div className="small muted">Raised by parent · teacher replied</div></div><div className="card" style={{ padding: '8px 16px', textAlign: 'center', background: 'var(--sunk)', border: 0 }}><b style={{ fontSize: 22 }}>{q.from}</b><div className="small muted">Published</div></div><I n="chev" c="var(--i4)" /><div className="card" style={{ padding: '8px 16px', textAlign: 'center', background: 'var(--gs)', border: 0 }}><b style={{ fontSize: 22, color: 'var(--g)' }}>{q.proposed || S.maths}</b><div className="small muted">Proposed</div></div></div></Card>
            <Card title="How it got here">
              <div className="col" style={{ gap: 14 }}>
                <div className="row" style={{ alignItems: 'flex-start' }}><Av who="parent" s={30} /><div style={{ flex: 1 }}><div className="small"><b>Sunita Kumar · Parent</b> <span className="muted">30 Jan</span></div><div className="bubble" style={{ marginTop: 4 }}>{q.text}{q.evidence && <div className="crit" style={{ marginTop: 8, background: '#fff' }}><I n="file" s={14} /><span className="small">submission-receipt.pdf</span></div>}</div></div></div>
                <div className="row" style={{ alignItems: 'flex-start' }}><Av who="teacher" s={30} /><div style={{ flex: 1 }}><div className="small"><b>Priya Rao · Teacher</b> <span className="muted">2 Feb</span></div><div className="bubble" style={{ marginTop: 4 }}>{q.note}</div></div></div>
              </div>
            </Card>
            <Card>{needs ? <div className="row wrap"><I n="lock" c="var(--i5)" /><span className="small muted" style={{ flex: 1 }}>The report changes only after you approve. Aarav and his parent are told the outcome either way.</span><Btn onClick={() => decide(false)}>Keep {q.from} with a note</Btn><Btn k="p" icon="check" onClick={() => decide(true)}>Approve change to {q.proposed}</Btn></div> : <Note icon="check">{q.st === 'changed' ? `Approved. The report now shows ${S.maths}%.` : `Kept at ${q.from}%.`} Sunita has been notified.</Note>}</Card>
          </div>
        )}
      </div>
    </>
  );
}

export function ResultsDay() {
  const { S } = useApp();
  const appr = approvedCount(S);
  return <SimplePage title="Results Day" sub="Term 2 · Friday 30 January, 08:00" note="Results publish automatically once every class is approved. Families get a notification at 08:00 and can raise a query for 7 days."
    stats={[['Publishes in', S.published ? 'Published' : '8 days', 'Automatically at 08:00', 'info'], ['Classes approved', `${appr} / 16`, appr === 16 ? 'Ready' : `${16 - appr} waiting`, appr === 16 ? 'ok' : 'acc'], ['Families notified', S.published ? '574' : '0', 'At publish time', 'ok']]}
    table={{ title: 'Readiness by year', cols: ['Year', 'Approved', 'Status'], rows: [['Year 7', '14 / 14', 'ok::Ready'], ['Year 8', '15 / 15', 'ok::Ready'], ['Year 9', '15 / 15', 'ok::Ready'], ['Year 10', `${appr} / 16`, appr === 16 ? 'ok::Ready' : `acc::${16 - appr} not approved`], ['Year 11', '12 / 12', 'ok::Ready']] }} />;
}
export function Staff() {
  return <SimplePage title="Staff" sub="Marking and results progress this week"
    table={{ title: 'Teachers', cols: ['Teacher', 'Subject', 'Marking', 'Results'], rows: [['Priya Rao', 'Mathematics', '86%', 'ok::On track'], ['Farah Khan', 'English', '94%', 'ok::Submitted'], ['Arjun Mehta', 'Physics', 'acc::52% · 2 overdue', 'bad::Missing marks'], ['Lina George', 'Chemistry', '61%', 'bad::Not submitted'], ['Omar Siddiqui', 'History', '90%', 'ok::Submitted']] }}
    side={{ title: 'Needs a nudge', items: [['Arjun Mehta', '10B Physics marks missing', 'bad::Overdue'], ['Lina George', '10C Chemistry not submitted', 'acc::Due Wed']] }} />;
}
export function Reports() {
  const { toast } = useApp();
  const rows = [['Term 2 results · Year 10', 'Averages, grade spread, ineligible students', 'PDF'], ['Attendance by year', 'Term to date, with medical notes', 'PDF'], ['Marking progress', 'By teacher and class', 'CSV'], ['Result queries', 'Raised, changed and closed', 'PDF']];
  return (
    <SimplePage title="Reports" sub="Download or share with governors">
      <Card flush>{rows.map(([t, s, f]) => <Row key={t}><span className="av" style={{ width: 36, height: 36, borderRadius: 9, background: 'var(--gs)', color: 'var(--g)' }}><I n="file" s={17} /></span><div style={{ flex: 1 }}><div className="strong">{t}</div><div className="small muted">{s}</div></div><B k="info" dot={false}>{f}</B><Btn s icon="download" onClick={() => toast(`${t} ready · in a live school this downloads as ${f}`)}>Download</Btn></Row>)}</Card>
    </SimplePage>
  );
}
