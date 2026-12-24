// ───────────────────────────────────────────────────────────────
// ESPN auto-updater. Pulls the schedule + box scores from ESPN's public
// JSON API and recomputes every derived player stat.
//   CLI:   npm run update-games         (writes data/*.json)
//   App:   Game Log → "Update from ESPN" (in-browser; then Save to data/)
// Pure apart from the injected `fetchJson`, so it runs in Node and the browser.
// ───────────────────────────────────────────────────────────────
import type { BoxLine, Dataset, Fact, Game, Player } from '../types';
import { isFuzzyMatch } from './fuzzy';
import { fmtDate, isEmpty } from './format';

export const ESPN_TEAM_ID = '150';
export const SEASON = 2027; // ESPN labels 2026–27 as 2027
/** Last game in scope for the Jan 6 tenting test. */
export const SCOPE_END = '2027-01-05';
const BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball';

export interface UpdateOptions {
  fetchJson: (url: string) => Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Include games after SCOPE_END (default false). */
  all?: boolean;
  /** Re-fetch box scores even for games already synced. */
  force?: boolean;
  today?: string;
}
export interface UpdateResult { ds: Dataset; log: string[]; changedGames: string[] }

/** ESPN dates are UTC; K-Ville cares about the Eastern-time calendar date. */
export function easternDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

const COMPUTED = 'Computed from ESPN box scores';
/** Only overwrite facts that are empty, unverified, or were computed earlier — never a fact you verified by hand. */
export function canWrite(f: Fact | undefined): boolean {
  return !f || isEmpty(f.value) || !!f.needsVerification || (f.source ?? '').startsWith('Computed') || (f.source ?? '').startsWith('ESPN');
}
function put(block: Record<string, Fact>, key: string, value: Fact['value'], source = COMPUTED) {
  if (!canWrite(block[key])) return false;
  block[key] = { value, needsVerification: false, source };
  return true;
}

function findPlayer(players: Player[], name: string): Player | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').trim();
  return players.find((p) => norm(p.name) === norm(name)) ?? players.find((p) => isFuzzyMatch(name, p.name, p.aliases.filter((a) => a.length > 4)));
}

const num = (s: string | undefined) => (s === undefined || s === '' || s === '--' ? undefined : Number(s));

function shortDate(iso: string) { return fmtDate(iso, { month: 'short', day: 'numeric' }); }

export async function updateFromEspn(input: Dataset, opts: UpdateOptions): Promise<UpdateResult> {
  const ds: Dataset = structuredClone(input);
  const log: string[] = [];
  const changedGames: string[] = [];
  const sched = await opts.fetchJson(`${BASE}/teams/${ESPN_TEAM_ID}/schedule?season=${SEASON}`);
  const events: any[] = sched?.events ?? []; // eslint-disable-line @typescript-eslint/no-explicit-any
  log.push(`ESPN schedule: ${events.length} regular-season games`);

  for (const ev of events) {
    const date = easternDate(ev.date);
    if (!opts.all && date > SCOPE_END) continue;
    const comp = ev.competitions?.[0];
    const opp = comp?.competitors?.find((c: any) => c.team?.id !== ESPN_TEAM_ID); // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!opp) continue;
    const oppName: string = opp.team?.location ?? opp.team?.displayName ?? 'Unknown';

    let g = ds.games.find((x) => x.espnId === ev.id)
      ?? ds.games.find((x) => x.date === date && x.type === 'regular')
      ?? ds.games.find((x) => x.type === 'regular' && Math.abs(Date.parse(x.date) - Date.parse(date)) <= 86_400_000 && isFuzzyMatch(x.opponent, oppName));
    if (!g) {
      const home = comp.competitors.find((c: any) => c.team?.id === ESPN_TEAM_ID)?.homeAway === 'home'; // eslint-disable-line @typescript-eslint/no-explicit-any
      g = {
        id: `${date}-${oppName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, date, opponent: oppName, opponentRank: null, type: 'regular',
        location: comp.neutralSite ? 'neutral' : home ? 'home' : 'away', arena: comp.venue?.fullName ?? '', city: [comp.venue?.address?.city, comp.venue?.address?.state].filter(Boolean).join(', '),
        event: null, result: null, dukeScore: null, oppScore: null, halftime: null, leaders: null, recordAfter: null, tv: null, attendance: null,
        notes: [], boxScore: [], source: null, unverified: [],
      };
      ds.games.push(g);
      log.push(`+ Added new game: ${date} ${oppName}`);
    }
    g.espnId = ev.id;
    if (!g.tv) g.tv = comp.broadcasts?.[0]?.media?.shortName ?? null;

    const completed = comp.status?.type?.completed;
    if (!completed) continue;
    const synced = g.result && g.boxScore.length > 0 && g.source?.startsWith('ESPN');
    if (synced && !opts.force) continue;

    const sum = await opts.fetchJson(`${BASE}/summary?event=${ev.id}`);
    applySummary(g, sum, ds.players, log);
    changedGames.push(g.id);
  }

  ds.games.sort((a, b) => a.date.localeCompare(b.date));
  log.push(...recomputePlayers(ds));
  return { ds, log, changedGames };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function applySummary(g: Game, sum: any, players: Player[], log: string[]) {
  const hc = sum?.header?.competitions?.[0];
  const duke = hc?.competitors?.find((c: any) => c.team?.id === ESPN_TEAM_ID);
  const opp = hc?.competitors?.find((c: any) => c.team?.id !== ESPN_TEAM_ID);
  if (!duke || !opp) { log.push(`! ${g.opponent}: no competitors in summary`); return; }
  const ds = Number(duke.score), os = Number(opp.score);
  g.dukeScore = ds; g.oppScore = os; g.result = ds > os ? 'W' : 'L';
  const rank = (c: any) => { const r = Number(c.curatedRank?.current ?? c.rank); return r >= 1 && r <= 25 ? r : null; };
  g.opponentRank = rank(opp) ?? g.opponentRank;
  g.dukeRank = rank(duke);
  const total = duke.record?.find?.((r: any) => r.type === 'total')?.summary;
  if (total) g.recordAfter = String(total).replace('-', '–');
  const l1 = Number(duke.linescores?.[0]?.displayValue), o1 = Number(opp.linescores?.[0]?.displayValue);
  if (!Number.isNaN(l1) && !Number.isNaN(o1)) {
    g.halftime = l1 === o1 ? `Tied ${l1}–${o1}` : `Duke ${l1 > o1 ? 'led' : 'trailed'} ${l1}–${o1}`;
    if ((duke.linescores?.length ?? 0) > 2) g.notes = [...new Set([...g.notes, `Went to ${duke.linescores.length - 2 > 1 ? `${duke.linescores.length - 2}OT` : 'overtime'}`])];
  }
  const att = Number(sum.gameInfo?.attendance);
  if (att > 0) g.attendance = att;
  if (!g.arena && sum.gameInfo?.venue?.fullName) g.arena = sum.gameInfo.venue.fullName;
  if (!g.event && sum.header?.gameNote) g.event = sum.header.gameNote;
  if (!g.tv) g.tv = hc.broadcasts?.[0]?.media?.shortName ?? null;
  const headline = sum.article?.headline;
  if (headline && !g.notes.some((n) => n.startsWith('ESPN recap:'))) g.notes = [...g.notes, `ESPN recap: ${headline}`];

  // box score
  const team = sum.boxscore?.players?.find((t: any) => t.team?.id === ESPN_TEAM_ID);
  const st = team?.statistics?.[0];
  if (st) {
    const keys: string[] = st.keys ?? [];
    const at = (stats: string[], k: string) => stats[keys.indexOf(k)];
    const lines: BoxLine[] = [];
    for (const a of st.athletes ?? []) {
      if (a.didNotPlay || !a.stats?.length) continue;
      const p = findPlayer(players, a.athlete?.displayName ?? '');
      if (!p) { log.push(`! ${g.opponent}: couldn't match "${a.athlete?.displayName}" to a roster player`); continue; }
      const s: string[] = a.stats;
      const min = num(at(s, 'minutes'));
      if (!min && !num(at(s, 'points'))) continue;
      lines.push({
        playerId: p.id, started: !!a.starter, min, pts: num(at(s, 'points')) ?? 0, reb: num(at(s, 'rebounds')) ?? 0, ast: num(at(s, 'assists')) ?? 0,
        stl: num(at(s, 'steals')), blk: num(at(s, 'blocks')), to: num(at(s, 'turnovers')),
        fg: at(s, 'fieldGoalsMade-fieldGoalsAttempted'), three: at(s, 'threePointFieldGoalsMade-threePointFieldGoalsAttempted'), ft: at(s, 'freeThrowsMade-freeThrowsAttempted'),
      });
    }
    if (lines.length) {
      g.boxScore = lines;
      g.leaders = { points: leader(lines, 'pts', players), rebounds: leader(lines, 'reb', players), assists: leader(lines, 'ast', players) };
    }
  }
  g.unverified = g.unverified.filter((u) => !['halftime', 'attendance', 'boxScore', 'result', 'leaders'].includes(u) || (u === 'attendance' && !g.attendance));
  g.source = `ESPN (synced ${new Date().toISOString().slice(0, 10)})`;
  log.push(`✓ ${g.date} ${g.result} ${g.dukeScore}–${g.oppScore} vs ${g.opponent} · ${g.boxScore.length} box lines · half: ${g.halftime ?? '?'} · att ${g.attendance ?? '?'}`);
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function leader(lines: BoxLine[], k: 'pts' | 'reb' | 'ast', players: Player[]): string {
  const max = Math.max(...lines.map((l) => l[k]));
  const top = lines.filter((l) => l[k] === max).map((l) => players.find((p) => p.id === l.playerId)?.name ?? l.playerId);
  return top.length > 1 ? `Tied: ${top.join(' / ')} (${max})` : `${top[0]} (${max})`;
}

const made = (s?: string) => (s ? Number(s.split('-')[0]) || 0 : 0);
const att = (s?: string) => (s ? Number(s.split('-')[1]) || 0 : 0);
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Recompute season stats, highs, starts, games missed and newcomer firsts from regular-season box scores. */
export function recomputePlayers(ds: Dataset): string[] {
  const log: string[] = [];
  const games = ds.games.filter((g) => g.type === 'regular' && g.result).sort((a, b) => a.date.localeCompare(b.date));
  const withBox = games.filter((g) => g.boxScore.length);
  if (!withBox.length) return ['No box scores yet — player stats unchanged'];
  const missingBox = games.length - withBox.length;
  const src = `${COMPUTED} (${withBox.length} regular-season games${missingBox ? `; ${missingBox} missing` : ''})`;
  const vs = (g: Game) => `${g.location === 'away' ? 'at' : 'vs.'} ${g.opponent} (${shortDate(g.date)})`;

  for (const p of ds.players) {
    const rows = withBox.map((g) => ({ g, l: g.boxScore.find((b) => b.playerId === p.id) })).filter((x) => x.l) as { g: Game; l: BoxLine }[];
    const S = p.categories.seasonStats as unknown as Record<string, Fact>;
    const gp = rows.length;
    const sum = (f: (l: BoxLine) => number) => rows.reduce((t, r) => t + f(r.l), 0);
    const T = {
      min: sum((l) => l.min ?? 0), pts: sum((l) => l.pts), reb: sum((l) => l.reb), ast: sum((l) => l.ast), stl: sum((l) => l.stl ?? 0), blk: sum((l) => l.blk ?? 0), to: sum((l) => l.to ?? 0),
      fgm: sum((l) => made(l.fg)), fga: sum((l) => att(l.fg)), tpm: sum((l) => made(l.three)), tpa: sum((l) => att(l.three)), ftm: sum((l) => made(l.ft)), fta: sum((l) => att(l.ft)),
    };
    const per = (n: number) => (gp ? r1(n / gp) : 0);
    const pctv = (m: number, a: number) => (a ? r1((m / a) * 100) : 0);
    const vals: Record<string, Fact['value']> = {
      gp, mpg: per(T.min), ppg: per(T.pts), rpg: per(T.reb), apg: per(T.ast), spg: per(T.stl), bpg: per(T.blk), topg: per(T.to),
      fgPct: pctv(T.fgm, T.fga), threePct: pctv(T.tpm, T.tpa), ftPct: pctv(T.ftm, T.fta), astTo: T.to ? Math.round((T.ast / T.to) * 100) / 100 : null,
      fgMadeAtt: `${T.fgm}-${T.fga}`, threeMadeAtt: `${T.tpm}-${T.tpa}`, ftMadeAtt: `${T.ftm}-${T.fta}`,
    };
    for (const [k, v] of Object.entries(vals)) S[k] = { value: v, needsVerification: false, source: src };

    // Season highs
    const H = p.categories.highs as unknown as Record<string, Fact>;
    const highOf = (label: string, f: (l: BoxLine) => number | undefined) => {
      const scored = rows.map((r) => ({ r, v: f(r.l) ?? 0 })).filter((x) => x.v > 0);
      if (!scored.length) return null;
      const max = Math.max(...scored.map((x) => x.v));
      const at = scored.filter((x) => x.v === max).map((x) => vs(x.r.g));
      return `${max} ${label} ${at.join('; ')}`;
    };
    const highs: [string, string, (l: BoxLine) => number | undefined][] = [
      ['points', 'pts', (l) => l.pts], ['rebounds', 'reb', (l) => l.reb], ['assists', 'ast', (l) => l.ast], ['blocks', 'blk', (l) => l.blk],
      ['steals', 'stl', (l) => l.stl], ['threes', '3PM', (l) => made(l.three)], ['minutes', 'min', (l) => l.min],
    ];
    for (const [k, label, f] of highs) { const v = highOf(label, f); if (v) put(H, k, v, `${COMPUTED} — regular season only`); }

    // Role / availability
    const starts = rows.filter((r) => r.l.started).length;
    const R = p.categories.role as unknown as Record<string, Fact>;
    put(R, 'starts', `${starts} starts in ${gp} games (of ${withBox.length})`, src);
    const A = p.categories.availability as unknown as Record<string, Fact>;
    const missed = withBox.filter((g) => !g.boxScore.some((b) => b.playerId === p.id));
    if (missed.length && missed.length < withBox.length) put(A, 'gamesMissed', missed.map(vs), `${COMPUTED} — did not appear (DNP, injury or coach's decision)`);
    else if (!missed.length) put(A, 'gamesMissed', 'Has appeared in every regular-season game', src);

    // Newcomer firsts
    if (p.freshman || p.transfer) {
      const M = p.categories.milestones as unknown as Record<string, Fact>;
      const fs = rows.find((r) => r.l.started);
      if (fs) put(M, 'firstStart', vs(fs.g), src);
      const fp = rows.find((r) => r.l.pts > 0);
      if (fp) put(M, 'firstPoints', `${vs(fp.g)} — ${fp.l.pts} pts`, src);
      const dd = rows.find((r) => [r.l.pts, r.l.reb, r.l.ast, r.l.stl ?? 0, r.l.blk ?? 0].filter((x) => x >= 10).length >= 2);
      if (dd) put(M, 'firstDoubleDouble', `${vs(dd.g)} — ${dd.l.pts} pts, ${dd.l.reb} reb${dd.l.ast >= 10 ? `, ${dd.l.ast} ast` : ''}`, src);
    }
  }
  log.push(`Recomputed season stats & highs for ${ds.players.length} players from ${withBox.length} box scores${missingBox ? ` (${missingBox} games missing box scores!)` : ''}`);
  return log;
}
