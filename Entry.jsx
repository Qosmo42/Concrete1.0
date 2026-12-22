import { useState, useEffect, useRef } from 'react';
import { useApp } from './store.jsx';
import { myClasses } from './data.js';
import { LogoLight, Logo, I, B, Btn, CB, Bar, Note, Av } from './ui.jsx';

const DEMO_EMAIL = 'priya.rao@greenfield.edu.in';

/* ---------- Splash: brand moment while data loads, then sign in ---------- */
export function Splash() {
  const { go } = useApp();
  useEffect(() => { const t = setTimeout(() => go('teacher', 'signin'), 1800); return () => clearTimeout(t); }, []);
  return (
    <div className="splash" onClick={() => go('teacher', 'signin')} role="button" aria-label="Continue to sign in">
      {[360, 560, 760, 960].map((d) => <span key={d} className="ring" style={{ width: d, height: d }} />)}
      <div style={{ textAlign: 'center', position: 'relative' }}>
        <div style={{ display: 'grid', placeItems: 'center' }}><LogoLight s={72} /></div>
        <div style={{ fontFamily: 'var(--h)', fontWeight: 600, fontSize: 64, letterSpacing: '-0.04em', marginTop: 18, lineHeight: 1 }}>termly</div>
        <div style={{ color: 'var(--smut)', marginTop: 14 }}>Run the whole term in one calm place.</div>
        <div className="load"><i /></div>
      </div>
      <div className="small" style={{ position: 'absolute', bottom: 28, color: 'var(--smut)' }}>Greenfield Secondary · Term 2 · 2026–27</div>
    </div>
  );
}

/* ---------- shared brand panel for sign in, forgot password, one-time code ---------- */
function BrandPanel() {
  return (
    <div className="brandpanel">
      <div className="row g8" style={{ fontFamily: 'var(--h)', fontWeight: 600, fontSize: 24, letterSpacing: '-0.04em' }}><LogoLight s={32} />termly</div>
      <div style={{ maxWidth: 480, marginBottom: 'auto', marginTop: 60 }}>
        <h1 style={{ color: '#fff', fontSize: 44, lineHeight: 1.08 }}>Every class, every mark, one calm place.</h1>
        <p style={{ color: 'var(--smut)', fontSize: 16 }}>Attendance, assignments, marking and Results Day for the whole school, each person seeing only what they need.</p>
      </div>
      <div className="float" style={{ left: 48, bottom: 150, width: 280 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}><b>Exam eligibility</b><B k="ok">On track</B></div>
        <div className="row g8" style={{ margin: '6px 0 8px' }}><b style={{ fontFamily: 'var(--h)', fontSize: 26 }}>91%</b><span className="small muted">attendance · 85% needed</span></div><Bar p={91} mark={85} />
      </div>
      <div className="float" style={{ left: 330, bottom: 330, background: 'var(--acc)', padding: '8px 14px' }}><b className="small"><I n="shield" s={14} /> Term 2 results approved</b></div>
      <div className="float row g8" style={{ left: 330, bottom: 80, background: 'var(--ink)', color: '#fff' }}><span className="av" style={{ width: 26, height: 26, background: 'var(--ok)' }}><I n="check" s={14} c="#fff" w={2.6} /></span><div><b>Marks released to 10B</b><div className="small" style={{ color: 'var(--smut)' }}>28 students & parents notified</div></div></div>
    </div>
  );
}

export function SignIn() {
  const { up, go } = useApp();
  const [em, setEm] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [keep, setKeep] = useState(true);
  const fill = () => { setEm(DEMO_EMAIL); setPw('demo-password'); setErr(''); };
  const submit = (e) => {
    e.preventDefault();
    if (!em.includes('@')) { setErr('Enter your school email, for example ' + DEMO_EMAIL); return; }
    if (!pw) { setErr('Enter your password'); return; }
    up((s) => { s.signedIn = true; s.notifs.filter((n) => n.to === 'teacher').forEach((n) => { n.read = true; }); });
    go('teacher', 'first');
  };
  return (
    <div className="signin">
      <BrandPanel />
      <div className="signform">
        <form className="col" style={{ width: '100%', maxWidth: 440, gap: 16 }} onSubmit={submit}>
          <span className="badge b-g" style={{ alignSelf: 'flex-start' }}><span className="av" style={{ width: 16, height: 16, background: 'var(--g)', fontSize: 9 }}>G</span>Greenfield Secondary</span>
          <h1>Sign in to Termly</h1>
          <div className="muted" style={{ marginTop: -6 }}>Use your school account. We’ll take you to the right home for your role.</div>
          <div className="grid g2"><button type="button" className="btn sec" onClick={fill}><b style={{ color: '#4285F4' }}>G</b>Continue with Google</button><button type="button" className="btn sec" onClick={fill}><b style={{ color: '#F25022' }}>■</b>Continue with Microsoft</button></div>
          <div className="row g8 small muted"><span style={{ flex: 1, height: 1, background: 'var(--line)' }} />or with email<span style={{ flex: 1, height: 1, background: 'var(--line)' }} /></div>
          <label className="f">School email<input className="inp" id="si-email" type="email" autoComplete="username" placeholder="name@greenfield.edu.in" value={em} onChange={(e) => { setEm(e.target.value); setErr(''); }} /></label>
          <div className="col" style={{ gap: 6 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}><label className="strong small" htmlFor="si-pass">Password</label><button type="button" className="link" onClick={() => go('teacher', 'forgot')}>Forgot password?</button></div>
            <input className="inp" id="si-pass" type="password" autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => { setPw(e.target.value); setErr(''); }} />
          </div>
          <div className="row g8"><CB on={keep} onClick={() => setKeep(!keep)} label="Keep me signed in" /><span className="small">Keep me signed in on this device</span><div className="sp" /><button type="button" className="link" onClick={fill}>Use demo account</button></div>
          {err && <Note k="b">{err}</Note>}
          <button className="btn p" type="submit" style={{ height: 48 }}>Sign in</button>
          <div className="small muted">Parent joining for the first time? <span className="strong" style={{ color: 'var(--g)' }}>Use your invite code</span></div>
        </form>
      </div>
    </div>
  );
}

export function Forgot() {
  const { up, go } = useApp();
  const [em, setEm] = useState(DEMO_EMAIL);
  return (
    <div className="signin">
      <BrandPanel />
      <div className="signform">
        <form className="col" style={{ width: '100%', maxWidth: 440, gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (em.includes('@')) { up((s) => { s.otpEmail = em; }); go('teacher', 'otp'); } }}>
          <button type="button" className="link" style={{ color: 'var(--i7)', alignSelf: 'flex-start' }} onClick={() => go('teacher', 'signin')}><I n="left" s={14} />Back to sign in</button>
          <span className="icontile"><I n="lock" s={20} /></span>
          <h1>Forgot your password?</h1>
          <div className="muted" style={{ marginTop: -6 }}>Enter your school email and we’ll send a 6-digit code. It works for every role, including parents.</div>
          <label className="f">School email<div className="field"><span style={{ position: 'absolute', left: 12, top: 12 }}><I n="user" s={17} c="var(--i4)" /></span><input className="inp" id="fp-email" type="email" style={{ paddingLeft: 38, borderColor: 'var(--g)' }} value={em} onChange={(e) => setEm(e.target.value)} /></div></label>
          <button className="btn p" type="submit" style={{ height: 48 }} disabled={!em.includes('@')}>Send code</button>
          <div className="crit small"><I n="shield" s={16} c="var(--i5)" />Signed in with Google or Microsoft? Reset your password there instead.</div>
        </form>
      </div>
    </div>
  );
}

export function Otp() {
  const { S, up, go } = useApp();
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [left, setLeft] = useState(24);
  const refs = useRef([]);
  useEffect(() => { const t = setInterval(() => setLeft((x) => (x > 0 ? x - 1 : 0)), 1000); return () => clearInterval(t); }, []);
  const set = (i, v) => { const d = v.replace(/\D/g, '').slice(-1); const n = [...code]; n[i] = d; setCode(n); if (d && i < 5) refs.current[i + 1].focus(); };
  const full = code.every((c) => c);
  const verify = () => { up((s) => { s.signedIn = true; s.notifs.filter((n) => n.to === 'teacher').forEach((n) => { n.read = true; }); }); go('teacher', 'first'); };
  return (
    <div className="signin">
      <BrandPanel />
      <div className="signform">
        <form className="col" style={{ width: '100%', maxWidth: 440, gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (full) verify(); }}>
          <button type="button" className="link" style={{ color: 'var(--i7)', alignSelf: 'flex-start' }} onClick={() => go('teacher', 'forgot')}><I n="left" s={14} />Use a different email</button>
          <span className="icontile"><I n="msg" s={20} /></span>
          <h1>Check your email</h1>
          <div className="muted" style={{ marginTop: -6 }}>We sent a 6-digit code to {S.otpEmail || DEMO_EMAIL}. It expires in 10 minutes.</div>
          <div className="otp">{code.map((c, i) => <input key={i} id={'otp-' + i} ref={(el) => { refs.current[i] = el; }} inputMode="numeric" aria-label={`Digit ${i + 1}`} value={c} onChange={(e) => set(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Backspace' && !c && i > 0) refs.current[i - 1].focus(); }} />)}</div>
          <div className="row g8 small muted"><I n="clock" s={15} />{left ? `Didn’t get it? Resend in 0:${String(left).padStart(2, '0')}` : <button type="button" className="link" onClick={() => setLeft(24)}>Resend code</button>}<div className="sp" /><button type="button" className="link" onClick={() => setCode('481926'.split(''))}>Paste code from email (demo)</button></div>
          <button className="btn p" type="submit" style={{ height: 48 }} disabled={!full}>Verify and continue</button>
        </form>
      </div>
    </div>
  );
}

/* ---------- First sign-in: full screen, role-aware set-up ---------- */
export function First() {
  const { S, up, go } = useApp();
  const mine = myClasses(S);
  const [sel, setSel] = useState(S.confirmed.length ? S.confirmed : mine.filter((c) => c.form !== '11C').map((c) => c.id));
  const has10B = mine.some((c) => c.id === '10B-Mathematics');
  const confirm = (ids) => { up((s) => { s.confirmed = ids; }); go('teacher', 'today'); };
  return (
    <div className="fullpage">
      <div className="fp-top"><div className="row g8" style={{ fontFamily: 'var(--h)', fontWeight: 600, fontSize: 22, letterSpacing: '-0.04em' }}><Logo s={28} />termly</div><div className="sp" /><span className="small muted">Step 1 of 3</span></div>
      <div className="fp-body">
        <div className="segs"><i className="on" /><i /><i /></div>
        <div className="split" style={{ gridTemplateColumns: 'minmax(0,1fr) 380px' }}>
          <div className="col">
            <div className="row g12"><Av who="teacher" s={48} /><div><h1 style={{ fontSize: 36 }}>Welcome, Priya</h1><div className="muted">You’re set up as a Maths teacher. Let’s check your classes before Term 2 starts.</div></div></div>
            <section className="card flush">
              <div className="hd"><b style={{ flex: 1 }}>Your classes this term</b><span className="small muted">From the school timetable</span></div>
              {mine.map((c) => (
                <div key={c.id} className="lrow" style={{ cursor: 'pointer' }} onClick={() => setSel(sel.includes(c.id) ? sel.filter((x) => x !== c.id) : [...sel, c.id])}>
                  <CB on={sel.includes(c.id)} label={c.id} /><div style={{ flex: 1 }}><div className="strong">{c.form} · {c.s}</div><div className="small muted">{c.form === '10B' ? 'Daily' : c.form === '10A' ? 'Mon, Wed, Fri' : c.form === '11C' ? 'Wed, Fri' : 'Tue, Thu'} · {c.room}{c.form === '10B' ? ' · Form tutor' : ''}</div></div>
                  <span className="small muted">{c.n} students</span>{c.form === '11C' && !sel.includes(c.id) && <B k="acc">Not on your timetable?</B>}
                </div>
              ))}
            </section>
            {!has10B && <Note k="w"><b>10B Mathematics isn’t assigned to you yet.</b> The admin assigns classes in Classes & subjects. Switch to Admin to do it.</Note>}
            <div className="row"><button className="link" onClick={() => go('teacher', 'help')}>Something wrong? Tell the admin</button><div className="sp" /><Btn onClick={() => confirm(mine.map((c) => c.id))}>Skip for now</Btn><Btn k="p" disabled={!sel.length} onClick={() => confirm(sel)}>Confirm {sel.length} classes</Btn></div>
          </div>
          <div className="col">
            <div className="card dark col" style={{ gap: 14 }}>
              <div className="ov" style={{ color: 'var(--acc)' }}>What’s next</div>
              {[['Confirm your classes', 'Rosters come from the school records'], ['Choose notifications', 'Email, app, or a daily summary'], ['Quick tour', 'Marking, the answer key and Results Day']].map(([t, s], i) => <div key={t} className="row g12" style={{ alignItems: 'flex-start' }}><span className="gstep" style={{ background: i === 0 ? 'var(--acc)' : 'var(--side2)', color: i === 0 ? 'var(--ink)' : '#fff' }}>{i + 1}</span><div><b>{t}</b><div className="small muted">{s}</div></div></div>)}
            </div>
            <div className="card col" style={{ gap: 10 }}>
              <b>School rules you’ll see in Termly</b>
              {[['users', `${S.rules.minAtt}% attendance to sit finals`], ['clock', `Late work: −${S.rules.penalty}% a day, up to ${S.rules.maxLate} days`], ['shield', 'Results need the principal’s sign-off']].map(([ic, t]) => <div key={t} className="row g8 small"><span className="av" style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--gs)', color: 'var(--g)' }}><I n={ic} s={14} /></span>{t}</div>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
