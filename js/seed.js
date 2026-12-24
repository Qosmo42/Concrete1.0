// Demo data: engine se ball-by-ball simulate hota hai, isliye scorecard/commentary sab asli calculation se bante hain.
import { mkBall, applyBall, newLive, summary, deriveInnings, toArr } from './engine.js';
const P1 = ['Rohit Meena', 'Karan Singh', 'Aman Joshi', 'Vikram Rathore', 'Deepak Sharma', 'Harsh Vyas', 'Manish Paliwal', 'Sunil Gurjar', 'Ravi Chouhan', 'Nitin Bhatt', 'Arjun Soni'];
const P2 = ['Rahul Shekhawat', 'Ishan Yadav', 'Pankaj Jain', 'Mohit Saini', 'Sachin Rawat', 'Yash Agarwal', 'Lokesh Kumawat', 'Tarun Mathur', 'Gaurav Khandelwal', 'Dev Pareek', 'Kunal Bansal'];
const rng = seed => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
function play(info, live, rnd, maxLegal, inning) {
  const bowlers = (inning.team === info.team1 ? info.players2 : info.players1).slice(5).reverse(); let bi = 0;
  const bat = toArr(inning.team === info.team1 ? info.players1 : info.players2);
  if (!live.striker) { live.striker = bat[0]; live.nonStriker = bat[1]; }
  while (live.cur === inning.k && live.status !== 'break' && live.status !== 'completed') {
    const d = deriveInnings(live.innings[live.cur], info); if (d.legal >= maxLegal) break;
    if (!live.bowler) { bi = (bi + 1) % 5; live.bowler = bowlers[bi]; if (live.bowler === live.lastBowler) live.bowler = bowlers[(bi + 1) % 5]; }
    const x = rnd(); let o = { n: 0 };
    if (x < .30) o = { n: 0 }; else if (x < .60) o = { n: 1 }; else if (x < .68) o = { n: 2 }; else if (x < .70) o = { n: 3 }; else if (x < .83) o = { n: 4 }; else if (x < .90) o = { n: 6 };
    else if (x < .94) o = { ex: 'wd', n: 0 }; else if (x < .95) o = { ex: 'nb', n: 1 }; else if (x < .965) o = { ex: 'lb', n: 1 };
    else o = { n: 0, w: ['bowled', 'caught', 'lbw', 'caught', 'runout'][Math.floor(rnd() * 5)], by: bowlers[Math.floor(rnd() * 5)] };
    const r = applyBall(info, live, mkBall({ ...o, striker: live.striker, nonStriker: live.nonStriker, bowler: live.bowler })); Object.assign(live, r.live);
  }
}
function simulate(info, seed, firstBalls = 1e9, secondBalls = 1e9) {
  const rnd = rng(seed), live = newLive(info);
  play(info, live, rnd, firstBalls, { team: live.innings[0].team, k: 0 });
  if (live.cur === 1 && live.status === 'break') { live.status = 'live'; const b = toArr(live.innings[1].team === info.team1 ? info.players1 : info.players2); live.striker = b[0]; live.nonStriker = b[1]; live.bowler = ''; live.lastBowler = ''; }
  if (live.cur === 1) play(info, live, rnd, secondBalls, { team: live.innings[1].team, k: 1 });
  return live;
}
export function seedData() {
  const day = 864e5, now = Date.now(), D = { settings: {}, matchInfo: {}, matchSum: {}, matchLive: {}, videos: {}, news: {}, activity: {} };
  D.settings = { siteName: 'Boundary Live', tagline: 'Every ball. Every boundary.', banner: 'Udaipur Premier Cup 2026 — roz shaam 4 baje se LIVE', bannerOn: true, featured: 'm1', autoNews: true,
    about: 'Boundary Live ek fan-made cricket score website hai — live score, scorecard, videos aur match updates ek jagah. Ye kisi cricket board se affiliated nahi hai.', contactEmail: 'contact@example.com', contactPhone: '+91 90000 00000', youtube: '', instagram: '', whatsapp: '' };
  const mk = (id, info, balls1, balls2, seed) => { D.matchInfo[id] = info; const live = info.date > now ? newLive(info) : simulate(info, seed, balls1, balls2); D.matchLive[id] = live; D.matchSum[id] = summary(info, live); };
  const base = { series: 'Udaipur Premier Cup', venue: 'City Cricket Ground, Udaipur', format: 'T20', overs: 20, batFirst: 1 };
  mk('m1', { ...base, title: 'Lions vs Royals — Match 7', team1: 'Udaipur Lions', team2: 'Jaipur Royals', t1s: 'UDL', t2s: 'JPR', players1: P1, players2: P2, toss: 'Udaipur Lions won the toss and chose to bat', date: now - 3 * 36e5 }, 1e9, 61, 20);
  mk('m2', { ...base, title: 'Warriors vs Titans — Match 6', overs: 10, format: 'T10', team1: 'Mewar Warriors', team2: 'Kota Titans', t1s: 'MEW', t2s: 'KOT', players1: P2.slice().reverse(), players2: P1.slice().reverse(), toss: 'Kota Titans won the toss and chose to field', date: now - day }, 1e9, 1e9, 7);
  mk('m3', { ...base, title: 'Lions vs Warriors — Match 8', team1: 'Udaipur Lions', team2: 'Mewar Warriors', t1s: 'UDL', t2s: 'MEW', players1: P1, players2: P2.slice().reverse(), toss: '', date: now + day }, 0, 0, 1);
  mk('m4', { ...base, title: 'Royals vs Titans — Match 9', team1: 'Jaipur Royals', team2: 'Kota Titans', t1s: 'JPR', t2s: 'KOT', players1: P2, players2: P1.slice().reverse(), toss: '', date: now + 2 * day }, 0, 0, 2);
  const n = (id, title, message, ago) => D.news[id] = { title, message, createdAt: now - ago };
  n('n1', 'Lions vs Royals: Match 7 shuru', 'Toss ke baad Udaipur Lions ne pehle batting chuni. Live score match center me dekhein.', 3 * 36e5);
  n('n2', 'Warriors ne Titans ko hara diya', 'Match 6 ka poora scorecard Matches section me available hai.', day);
  n('n3', 'Agla match kal', 'Lions vs Warriors — Match 8, kal shaam 4 baje, City Cricket Ground.', 2 * 36e5);
  D.admins = {};
  return D;
}
