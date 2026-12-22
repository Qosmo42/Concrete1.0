import { useState, Fragment } from 'react';
import { useApp } from './store.jsx';
import { ROLES, journey } from './data.js';
import { I, Logo, LogoLight, Av, Btn, Drawer, Note } from './ui.jsx';

/* Sidebar items per role: the same items, order and sections as the Figma screens */
export const NAV = {
  admin: [['RECORDS', [['dashboard', 'Dashboard', 'home'], ['students', 'Students', 'user'], ['teachers', 'Teachers', 'users'], ['guardians', 'Parents & guardians', 'users'], ['classes', 'Classes & subjects', 'book']]], ['TERM', [['attendance', 'Attendance', 'checkbox'], ['rules', 'Term & rules', 'sliders'], ['results', 'Results', 'chart']]]],
  teacher: [['TEACH', [['today', 'Today', 'home'], ['myclasses', 'My classes', 'users'], ['attendance', 'Attendance', 'checkbox'], ['assignments', 'Assignments', 'clip'], ['marking', 'Marking', 'check'], ['results', 'Results', 'chart']]], ['INBOX', [['extensions', 'Extension requests', 'clock'], ['queries', 'Result queries', 'flag']]]],
  student: [['LEARN', [['home', 'Home', 'home'], ['assignments', 'Assignments', 'clip'], ['attendance', 'Attendance', 'checkbox'], ['results', 'Results', 'chart']]], ['HELP', [['extension', 'Request extension', 'clock']]]],
  principal: [['OVERSEE', [['overview', 'Overview', 'home'], ['approvals', 'Approvals', 'shield'], ['resultsday', 'Results Day', 'cal'], ['attendance', 'Attendance', 'checkbox'], ['queries', 'Result queries', 'flag']]], ['SCHOOL', [['staff', 'Staff', 'users'], ['reports', 'Reports', 'chart']]]],
  parent: [['FAMILY', [['overview', 'Overview', 'home'], ['attendance', 'Attendance', 'checkbox'], ['work', 'Work & marks', 'clip'], ['results', 'Results', 'chart']]], ['SCHOOL', [['messages', 'Messages', 'msg'], ['calendar', 'Calendar', 'cal']]]],
};
// which sidebar item is highlighted for screens that aren't in the sidebar
const PARENT_OF = { create: 'assignments', marks: 'assignments', review: 'assignments', first: 'today', marking: 'marking', profile: 'students' };

const counts = (S) => ({
  'admin.classes': S.forms.reduce((a, f) => a + f.subs.filter((x) => !x.t).length, 0),
  'teacher.marking': S.sub && !S.mark.released ? 1 : 0,
  'teacher.extensions': S.exts.filter((e) => e.st === 'pending').length,
  'teacher.queries': S.query && S.query.st === 'teacher' ? 1 : 0,
  'student.assignments': S.asg && !S.sub ? 1 : 0,
  'principal.approvals': S.res.filter((r) => r.st === 'ready').length,
  'principal.attendance': S.att.abs.filter((a) => a.st === 'sent').length,
  'principal.queries': S.query && S.query.st === 'principal' ? 1 : 0,
  'parent.messages': S.messages.length && !S.readMsgs ? 1 : 0,
  'parent.attendance': S.att.abs.filter((a) => a.st === 'needs').length,
});

export function DemoBar({ guide, setGuide }) {
  const { S, go, reset } = useApp();
  const j = journey(S);
  const nx = j.find((x) => !x.done);
  const [sure, setSure] = useState(false);
  return (
    <header className="demo">
      <div className="demo-l"><Logo s={24} /><span>Demo · viewing as</span></div>
      <nav className="roles" aria-label="Switch role">
        {Object.entries(ROLES).map(([k, r]) => {
          const unread = S.notifs.some((n) => n.to === k && !n.read);
          return (
            <button key={k} className={'role' + (S.role === k ? ' on' : '')} onClick={() => go(k)}>
              <Av who={k} s={24} />{unread && <span className="dot" />}<span>{r.role}</span>
            </button>
          );
        })}
      </nav>
      <div className="sp" />
      {nx ? <button className="next" title="Next step in the journey" onClick={() => go(...nx.go)}><I n="right" s={16} /><span>Next: {nx.t}</span></button>
        : <span className="badge b-ok"><i />Journey complete</span>}
      <Btn icon="map" onClick={() => setGuide(!guide)}>Guide</Btn>
      <Btn k={sure ? 'dan' : 'gh'} icon="reset" onClick={() => { if (sure) { reset(); setSure(false); } else { setSure(true); setTimeout(() => setSure(false), 3000); } }}>{sure ? 'Click again to reset' : 'Reset'}</Btn>
    </header>
  );
}

export function Sidebar() {
  const { S, go } = useApp();
  const r = S.role;
  const cur = S.scr[r];
  const active = PARENT_OF[cur] && r !== 'principal' ? PARENT_OF[cur] : cur;
  const c = counts(S);
  const me = ROLES[r];
  return (
    <aside className="side">
      <div className="brand"><LogoLight s={30} />termly</div>
      <div className="school"><div style={{ flex: 1 }}><b>Greenfield Secondary</b><span>Term 2 · 2026–27</span></div><I n="chevDown" s={16} c="var(--smut)" /></div>
      {NAV[r].map(([sec, items]) => (
        <Fragment key={sec}>
          <div className="navsec">{sec}</div>
          {items.map(([k, l, ic]) => (
            <button key={k} className={'nav' + (active === k ? ' on' : '')} aria-current={active === k ? 'page' : undefined} onClick={() => go(r, k)}>
              <I n={ic} />{l}{c[r + '.' + k] ? <span className="cnt">{c[r + '.' + k]}</span> : null}
            </button>
          ))}
        </Fragment>
      ))}
      <div className="side-foot">
        <button className={'nav' + (cur === 'help' ? ' on' : '')} onClick={() => go(r, 'help')}><I n="book" />Help & guides</button>
        <div className="me"><Av who={r} /><div style={{ flex: 1 }}><b>{me.name}</b><span>{me.title}</span></div><I n="more" c="var(--smut)" /></div>
      </div>
    </aside>
  );
}

export function Phone() {
  const { S, up, go } = useApp();
  const r = S.role;
  if (!['student', 'parent'].includes(r)) return null;
  const n = [...S.notifs].reverse().find((x) => x.to === r && !x.read && x.mobile);
  if (!n) return null;
  const owner = r === 'student' ? 'Aarav' : 'Sunita';
  const read = (s) => { s.notifs.find((x) => x.id === n.id).read = true; };
  return (
    <div className="phone" aria-label="Phone notification">
      <span className="lbl">{owner}’s phone</span>
      <button className="x" aria-label="Dismiss notification" onClick={() => up(read)}><I n="x" s={14} /></button>
      <div className="scr">
        <div style={{ opacity: 0.8 }}><I n="lock" s={16} /></div>
        <div className="small" style={{ marginTop: 10, opacity: 0.85 }}>{n.when || 'Thursday 22 January'}</div>
        <div className="clock">{n.clock || '9:41'}</div>
        <button className="nt" onClick={() => { up(read); go(...n.go); }}>
          <Logo s={30} />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', fontSize: 10, fontWeight: 600, color: 'var(--i5)', letterSpacing: '.06em' }}><span style={{ flex: 1 }}>TERMLY</span><span style={{ fontWeight: 400 }}>now</span></div>
            <div className="strong" style={{ fontSize: 13 }}>{n.title}</div>
            <div style={{ fontSize: 12, color: 'var(--i7)' }}>{n.body}</div>
          </div>
        </button>
        <div className="small" style={{ marginTop: 14, opacity: 0.85 }}>Tap to open Termly on {owner}’s laptop</div>
      </div>
    </div>
  );
}

export function Guide({ onClose }) {
  const { S, go } = useApp();
  const j = journey(S);
  const ni = j.findIndex((x) => !x.done);
  return (
    <Drawer title="The journey" sub="One assignment, five roles. Follow the steps in order, or explore freely." onClose={onClose}>
      <Note icon="spark">Everything is real: what one role does shows up for the next. Students and parents are notified on their phones (bottom right). Use <b>Reset</b> to start again.</Note>
      <ol className="guide">
        {j.map((x, i) => (
          <li key={i}>
            <span className={'gstep' + (x.done ? ' done' : i === ni ? ' now' : '')}>{x.done ? <I n="check" s={13} c="#fff" w={2.6} /> : i + 1}</span>
            <div style={{ flex: 1 }}><div className={x.done ? 'muted' : 'strong'}>{x.t}</div><div className="small muted">{ROLES[x.go[0]].role} · {ROLES[x.go[0]].name}</div></div>
            <Btn k={i === ni ? 'p' : 'sec'} s onClick={() => { go(...x.go); onClose(); }}>Go</Btn>
          </li>
        ))}
      </ol>
      <div className="card" style={{ background: 'var(--bg)' }}>
        <div className="strong" style={{ marginBottom: 6 }}>Also try</div>
        <div className="small muted">Sunita explains Aarav’s absences with a doctor’s note → Dr. Nair accepts it → his attendance and exam eligibility update everywhere. The admin can change the attendance rule or late penalty in Term & rules, and the whole system follows.</div>
      </div>
    </Drawer>
  );
}

export function Toast() {
  const { toastMsg } = useApp();
  if (!toastMsg) return null;
  return <div className="toast" role="status"><I n="check" c="#5FD19B" />{toastMsg}</div>;
}
