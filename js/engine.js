// Cricket scoring engine: ball log -> full scorecard. Pure functions, no DOM.
export const OUT_TYPES = ['bowled', 'caught', 'lbw', 'runout', 'stumped', 'hit wicket'];
export const toArr = x => Array.isArray(x) ? x.filter(v => v != null) : x ? Object.values(x) : [];
export const isLegal = b => b.ex !== 'wd' && b.ex !== 'nb';
export const total = b => (b.bat || 0) + (b.exr || 0);
const runsRun = b => b.ex === 'wd' ? b.exr - 1 : (b.ex === 'bye' || b.ex === 'lb') ? b.exr : b.bat;

export function mkBall(o) { // o: {n, ex, w, out, by, striker, nonStriker, bowler}
  const n = o.n | 0, ex = o.ex || '';
  return { bat: ex === 'bye' || ex === 'lb' || ex === 'wd' ? 0 : n, ex, exr: ex === 'wd' ? 1 + n : ex === 'nb' ? 1 : (ex === 'bye' || ex === 'lb') ? n : 0,
    w: o.w || '', out: o.w ? (o.out || o.striker) : '', by: o.by || '', striker: o.striker || '', nonStriker: o.nonStriker || '', bowler: o.bowler || '', t: Date.now() };
}
export function label(b) {
  if (b.w) return 'W' + (total(b) ? '+' + total(b) : '');
  if (b.ex === 'wd') return 'Wd' + (b.exr > 1 ? '+' + (b.exr - 1) : '');
  if (b.ex === 'nb') return 'Nb' + (b.bat ? '+' + b.bat : '');
  if (b.ex === 'bye') return 'B' + b.exr; if (b.ex === 'lb') return 'LB' + b.exr;
  return String(b.bat);
}
const howOut = b => ({ bowled: `b ${b.bowler}`, lbw: `lbw b ${b.bowler}`, caught: `c ${b.by || 'sub'} b ${b.bowler}`, stumped: `st ${b.by || 'wk'} b ${b.bowler}`, 'hit wicket': `hit wicket b ${b.bowler}`, runout: `run out (${b.by || 'direct'})` }[b.w] || b.w);

export function deriveInnings(inn, info = {}) {
  const balls = toArr(inn.balls), bat = {}, bowl = {}, order = [], overs = {}, fow = [], ex = { wd: 0, nb: 0, bye: 0, lb: 0 };
  let runs = 0, wkts = 0, legal = 0;
  const B = n => bat[n] || (order.push(n), bat[n] = { name: n, runs: 0, balls: 0, fours: 0, sixes: 0, out: '' });
  const W = n => bowl[n] || (bowl[n] = { name: n, balls: 0, runs: 0, wkts: 0, maidens: 0, wd: 0, nb: 0 });
  const comm = []; let ovStart = 0, prevStart = 0;
  balls.forEach((b, bi) => {
    const T = total(b), ov = Math.floor(legal / 6);
    runs += T; if (b.striker) B(b.striker); if (b.nonStriker) B(b.nonStriker);
    if (b.ex) ex[b.ex] += b.exr;
    if (b.ex !== 'wd' && b.striker) { const s = B(b.striker); s.balls++; if (!b.ex || b.ex === 'nb') { s.runs += b.bat; if (b.bat === 4) s.fours++; if (b.bat === 6) s.sixes++; } }
    if (b.bowler) { const w = W(b.bowler), k = b.bowler + '|' + ov, o = overs[k] || (overs[k] = { legal: 0, runs: 0, w }); 
      const conceded = b.bat + (b.ex === 'wd' || b.ex === 'nb' ? b.exr : 0); w.runs += conceded; o.runs += conceded;
      if (b.ex === 'wd') w.wd += b.exr; if (b.ex === 'nb') w.nb++;
      if (isLegal(b)) { w.balls++; o.legal++; }
      if (b.w && b.w !== 'runout') w.wkts++; }
    if (isLegal(b)) legal++;
    if (b.w) { wkts++; const o = B(b.out || b.striker); o.out = howOut(b); fow.push({ score: runs, wkts, name: o.name, over: `${Math.floor((legal - (isLegal(b) ? 1 : 0)) / 6)}.${(legal - (isLegal(b) ? 1 : 0)) % 6 + (isLegal(b) ? 1 : 0)}` }); }
    const ball = `${Math.floor((legal - (isLegal(b) ? 1 : 0)) / 6)}.${((legal - (isLegal(b) ? 1 : 0)) % 6) + (isLegal(b) ? 1 : 0)}`;
    const what = b.w ? `OUT! ${b.out || b.striker} ${howOut(b)}` : b.ex === 'wd' ? `WIDE${b.exr > 1 ? ' +' + (b.exr - 1) : ''}` : b.ex === 'nb' ? `NO BALL${b.bat ? ', ' + b.bat + ' off the bat' : ''}` : b.ex === 'bye' ? `${b.exr} bye${b.exr > 1 ? 's' : ''}` : b.ex === 'lb' ? `${b.exr} leg bye${b.exr > 1 ? 's' : ''}` : b.bat === 4 ? 'FOUR' : b.bat === 6 ? 'SIX' : b.bat === 0 ? 'no run' : `${b.bat} run${b.bat > 1 ? 's' : ''}`;
    if (isLegal(b) && legal % 6 === 0) { prevStart = ovStart; ovStart = bi + 1; }
    comm.push({ ball, text: `${b.bowler || 'Bowler'} to ${b.striker || 'batter'}, ${what}`, kind: b.w ? 'w' : b.bat === 6 ? 's' : b.bat === 4 ? 'f' : '', score: `${runs}/${wkts}` });
  });
  Object.values(overs).forEach(o => { if (o.legal === 6 && o.runs === 0) o.w.maidens++; });
  const squad = toArr(inn.team === info.team1 ? info.players1 : info.players2);
  const cur = balls.slice(ovStart), thisOver = (cur.length ? cur : balls.slice(prevStart)).map(label);
  const max = Math.min(10, squad.length > 1 ? squad.length - 1 : 10);
  return { team: inn.team, runs, wkts, legal, overs: `${Math.floor(legal / 6)}.${legal % 6}`, extras: ex, extrasTotal: ex.wd + ex.nb + ex.bye + ex.lb, maxWkts: max,
    batting: order.map(n => bat[n]), yetToBat: squad.filter(p => !bat[p]), bowling: Object.values(bowl), fow, commentary: comm.reverse(), thisOver,
    last: balls.slice(-12).map(label), crr: legal ? +(runs * 6 / legal).toFixed(2) : 0, balls };
}
export function deriveMatch(info = {}, live = {}) {
  const inn = toArr(live.innings).map(i => deriveInnings(i, info)), cur = live.cur | 0, c = inn[cur];
  const d = { info, live, innings: inn, cur, c, status: live.status || 'upcoming', result: live.result || '' };
  if (cur === 1 && inn[0]) { d.target = inn[0].runs + 1; d.need = Math.max(0, d.target - c.runs); d.ballsLeft = Math.max(0, info.overs * 6 - c.legal); d.rrr = d.ballsLeft ? +(d.need * 6 / d.ballsLeft).toFixed(2) : 0; }
  return d;
}
export function summary(info, live) { // compact object for list pages
  const d = deriveMatch(info, live), s = i => d.innings[i] && (d.innings[i].legal || i <= d.cur && d.status !== 'upcoming') ? `${d.innings[i].runs}/${d.innings[i].wkts}` : '';
  const o = i => d.innings[i] && s(i) ? d.innings[i].overs : '';
  return { status: d.status, cur: d.cur, result: d.result, t1: d.innings[0]?.team || '', t2: d.innings[1]?.team || '', s1: s(0), o1: o(0), s2: s(1), o2: o(1), updated: Date.now() };
}
export function newLive(info) {
  const first = info.batFirst === 2 ? info.team2 : info.team1, second = first === info.team1 ? info.team2 : info.team1;
  return { status: 'upcoming', cur: 0, result: '', striker: '', nonStriker: '', bowler: '', innings: [{ team: first, balls: [] }, { team: second, balls: [] }], notes: [] };
}
/** Apply one ball to `live` (mutates a clone) and handle rotation/end-of-innings. Returns {live, events[]} */
export function applyBall(info, liveIn, ball) {
  const live = JSON.parse(JSON.stringify(liveIn)), events = []; live.innings.forEach(i => i.balls = toArr(i.balls));
  const inn = live.innings[live.cur]; inn.balls.push(ball); live.status = 'live';
  let d = deriveInnings(inn, info), s = ball.striker, n = ball.nonStriker;
  if (runsRun(ball) % 2) [s, n] = [n, s];
  if (ball.w) { const nx = d.yetToBat.find(p => p !== s && p !== n) || ''; if ((ball.out || ball.striker) === s) s = nx; else n = nx; events.push(`WICKET! ${ball.out || ball.striker} ${howOut(ball)} — ${inn.team} ${d.runs}/${d.wkts} (${d.overs})`); }
  if (isLegal(ball) && d.legal % 6 === 0) { [s, n] = [n, s]; live.lastBowler = ball.bowler; live.bowler = ''; } 
  live.striker = s; live.nonStriker = n;
  const done = d.wkts >= d.maxWkts || d.legal >= info.overs * 6, target = live.cur === 1 ? deriveInnings(live.innings[0], info).runs + 1 : 0;
  if (live.cur === 1 && d.runs >= target) finish(info, live, events); else if (done) endInnings(info, live, events);
  return { live, events };
}
export function endInnings(info, live, events = []) {
  const a = deriveInnings(live.innings[0], info);
  if (live.cur === 0) { live.cur = 1; live.status = 'break'; live.striker = live.nonStriker = live.bowler = ''; events.push(`Innings break: ${a.team} ${a.runs}/${a.wkts} (${a.overs}). Target ${a.runs + 1}`); }
  else finish(info, live, events);
  return live;
}
function finish(info, live, events) {
  const a = deriveInnings(live.innings[0], info), b = deriveInnings(live.innings[1], info);
  live.result = b.runs > a.runs ? `${b.team} won by ${b.maxWkts - b.wkts} wicket${b.maxWkts - b.wkts > 1 ? 's' : ''}` : b.runs < a.runs ? `${a.team} won by ${a.runs - b.runs} run${a.runs - b.runs > 1 ? 's' : ''}` : 'Match tied';
  live.status = 'completed'; live.striker = live.nonStriker = live.bowler = ''; events.push(`RESULT: ${live.result}`);
}
export function undo(liveIn) {
  const live = JSON.parse(JSON.stringify(liveIn)); live.innings.forEach(i => i.balls = toArr(i.balls));
  let inn = live.innings[live.cur];
  if (!inn.balls.length && live.cur === 1) { live.cur = 0; inn = live.innings[0]; }
  const b = inn.balls.pop(); if (!b) return liveIn;
  live.status = 'live'; live.result = ''; live.striker = b.striker; live.nonStriker = b.nonStriker; live.bowler = b.bowler; return live;
}
