// Card generator — turns the structured JSON into flashcards / quiz items.
// Pure function: used by the app at runtime (so edits flow through instantly)
// and by scripts/generate-cards.ts to snapshot data/questions.json.
import type { Card, Dataset, Fact, Game, MediaData, Player } from '../types';
import { CATEGORIES, STAFF_FIELD_LABELS } from './categories';
import { fmtDate, formatValue, isEmpty } from './format';

const MEDIA_CATEGORY: Record<keyof Omit<MediaData, '_howTo'>, string> = {
  podcastEpisodes: 'podcast', bluePlanetVideos: 'bluePlanet', quotes: 'interviews', socialPosts: 'social', articles: 'interviews',
};

/** Stats from players with fewer games than this are excluded from stat cards. */
export const MIN_GP_FOR_STATS = 3;

function playerTags(p: Player, cat: string, deepCut?: boolean): string[] {
  const t = [cat];
  if (p.transfer) t.push('transfer');
  if (p.freshman) t.push('freshman');
  if (deepCut) t.push('deepcut');
  return t;
}

const gp = (p: Player) => Number(p.categories.seasonStats.gp.value ?? 0);

export function vsLabel(g: Game): string {
  if (g.type === 'event') return g.opponent;
  return `${g.location === 'away' ? 'at' : 'vs.'} ${g.opponentRank ? `No. ${g.opponentRank} ` : ''}${g.opponent}`;
}

export function scoreLine(g: Game): string | null {
  if (g.result == null || g.dukeScore == null || g.oppScore == null) return null;
  return `${g.result} ${g.dukeScore}–${g.oppScore}`;
}

function leaderName(s: string | undefined): string | null {
  if (!s || /^tied/i.test(s)) return null;
  return s.replace(/\s*\(\d+\)\s*$/, '').trim();
}

export function generateCards(ds: Dataset): Card[] {
  const cards: Card[] = [];
  const { players } = ds;
  const playerNames = players.map((p) => p.name);

  // ── 1. Player fact + reverse cards (18 categories) ──
  for (const p of players) {
    for (const cat of CATEGORIES) {
      const block = p.categories[cat.key] as unknown as Record<string, Fact>;
      for (const field of cat.fields) {
        const fact = block?.[field.key];
        if (!fact || isEmpty(fact.value) || field.noCard) continue;
        if (cat.key === 'seasonStats' && gp(p) < MIN_GP_FOR_STATS) continue;
        const answer = formatValue(fact.value, field.key);
        cards.push({
          id: `p.${p.id}.${cat.key}.${field.key}`, kind: 'fact', category: cat.key,
          prompt: field.q.replace('{name}', p.name), answer,
          accept: Array.isArray(fact.value) ? fact.value : undefined,
          playerId: p.id, field: `${cat.key}.${field.key}`,
          tags: playerTags(p, cat.key, cat.deepCut), needsVerification: fact.needsVerification,
        });

        if (field.reverse) {
          const values = Array.isArray(fact.value) ? fact.value : [formatValue(fact.value, field.key)];
          for (const v of values) {
            // only ask "who is…" if the value is unique to this player
            const shared = players.some((o) => {
              if (o.id === p.id) return false;
              const of = (o.categories[cat.key] as unknown as Record<string, Fact>)[field.key];
              if (!of || isEmpty(of.value)) return false;
              const ov = Array.isArray(of.value) ? of.value : [formatValue(of.value, field.key)];
              return ov.includes(v);
            });
            if (shared) continue;
            cards.push({
              id: `r.${p.id}.${cat.key}.${field.key}.${v}`, kind: 'reverse', category: cat.key,
              prompt: field.reverse.replace('{value}', String(v)), answer: p.name, accept: p.aliases,
              playerId: p.id, field: 'player', tags: playerTags(p, cat.key, cat.deepCut),
              needsVerification: fact.needsVerification,
            });
          }
        }
      }
    }
  }

  // ── 2. Stat-leader cards ──
  const statCat = CATEGORIES.find((c) => c.key === 'seasonStats')!;
  for (const field of statCat.fields) {
    if (!field.stat || field.key === 'gp') continue;
    const minGp = Math.max(field.stat.minGp ?? 0, MIN_GP_FOR_STATS);
    const ranked = players
      .filter((p) => gp(p) >= minGp && typeof (p.categories.seasonStats as unknown as Record<string, Fact>)[field.key]?.value === 'number')
      .map((p) => ({ p, v: (p.categories.seasonStats as unknown as Record<string, Fact>)[field.key].value as number }))
      .sort((a, b) => (field.stat!.lowerIsBetter ? a.v - b.v : b.v - a.v));
    if (ranked.length < 2) continue;
    const ord = ['leads', 'is second on the team in', 'is third on the team in'];
    ranked.slice(0, 3).forEach((r, i) => {
      cards.push({
        id: `s.${field.key}.${i + 1}`, kind: 'stat', category: 'seasonStats',
        prompt: `Who ${ord[i]} ${field.stat!.abbr}${minGp > MIN_GP_FOR_STATS ? ` (min. ${minGp} GP)` : ''}?`,
        answer: r.p.name, detail: `${r.v} ${field.stat!.abbr}`, accept: r.p.aliases, distractors: ranked.filter((x) => x.p.id !== r.p.id).slice(0, 5).map((x) => x.p.name),
        playerId: r.p.id, field: 'player', tags: ['seasonStats', 'stat-leader'],
      });
    });
  }

  // ── 3. Game cards ──
  const played = ds.games.filter((g) => g.result);
  for (const g of ds.games) {
    const when = fmtDate(g.date, { month: 'short', day: 'numeric' });
    const vs = vsLabel(g);
    const base = { category: 'games', gameId: g.id, tags: ['games', g.type] };
    const add = (suffix: string, prompt: string, answer: string, field: string, extra: Partial<Card> = {}) =>
      cards.push({ id: `g.${g.id}.${suffix}`, kind: 'game', prompt, answer, field, ...base, ...extra });

    if (g.type !== 'event') add('date', `On what date did/does Duke play ${vs}?`, fmtDate(g.date), 'game.date');
    add('venue', `Where was the ${g.opponent} game (${when}) played?`, `${g.arena}, ${g.city}`, 'game.venue', { accept: [g.arena] });
    if (g.event && g.type !== 'event') {
      add('event', `Duke's ${when} game ${vs} was part of which event?`, g.event, 'game.event');
      add('event-r', `Who did Duke play in the ${g.event}?`, g.opponent, 'game.opponent');
    }
    if (g.tv) add('tv', `What network televised Duke ${vs} (${when})?`, g.tv, 'game.tv');
    const sl = scoreLine(g);
    if (sl && g.dukeScore != null && g.oppScore != null) {
      add('score', `What was the final score of Duke ${vs} (${when})?`, sl, 'game.score', { accept: [`${g.dukeScore}-${g.oppScore}`, `${g.dukeScore} ${g.oppScore}`] });
      add('score-r', `Duke ${g.result === 'W' ? 'beat' : 'lost to'} which opponent ${g.dukeScore}–${g.oppScore}?`, g.opponent, 'game.opponent');
      const margin = Math.abs(g.dukeScore - g.oppScore);
      add('margin', `By how many points did Duke ${g.result === 'W' ? 'win' : 'lose'} ${vs}?`, String(margin), 'game.margin');
      if (g.opponentRank) add('rank', `What was ${g.opponent}'s AP ranking when Duke played them on ${when}?`, `No. ${g.opponentRank}`, 'game.rank', { accept: [String(g.opponentRank)] });
      if (g.recordAfter) add('record', `What was Duke's record after the ${g.opponent} game?`, g.recordAfter, 'game.record', { accept: [g.recordAfter.replace('–', '-')] });
      if (g.halftime) add('half', `What was the halftime score of Duke ${vs}?`, g.halftime, 'game.halftime');
      if (g.attendance) add('att', `What was the attendance for Duke ${vs}?`, String(g.attendance), 'game.attendance');
      const ld = g.leaders;
      const stat = [['points', 'scoring'], ['rebounds', 'rebounding'], ['assists', 'assists']] as const;
      for (const [k, word] of stat) {
        const name = leaderName(ld?.[k]);
        if (!name) continue;
        const pl = players.find((p) => p.name === name);
        add(`lead-${k}`, `Who led Duke in ${word} ${vs} (${when})?`, name, 'player', {
          detail: ld![k], accept: [name, ...(pl?.aliases ?? [])], playerId: pl?.id, distractors: playerNames.filter((n) => n !== name).slice(0, 8),
        });
      }
      if (g.dukeRank) add('dukerank', `What was Duke's AP ranking entering the ${g.opponent} game (${when})?`, `No. ${g.dukeRank}`, 'game.rank', { accept: [String(g.dukeRank)] });
      const dd: string[] = [];
      for (const line of g.boxScore) {
        const pl = players.find((p) => p.id === line.playerId);
        if (!pl) continue;
        const bt = { playerId: pl.id, tags: ['games', 'boxscore'] };
        if (line.pts >= 10) add(`box-${pl.id}`, `How many points did ${pl.name} score ${vs} (${when})?`, String(line.pts), 'game.boxpts', bt);
        if (line.reb >= 8) add(`boxr-${pl.id}`, `How many rebounds did ${pl.name} grab ${vs} (${when})?`, String(line.reb), 'game.boxreb', bt);
        if (line.ast >= 5) add(`boxa-${pl.id}`, `How many assists did ${pl.name} have ${vs} (${when})?`, String(line.ast), 'game.boxast', bt);
        if ([line.pts, line.reb, line.ast, line.stl ?? 0, line.blk ?? 0].filter((x) => x >= 10).length >= 2) dd.push(pl.name);
      }
      if (dd.length) add('dd', `Who recorded a double-double ${vs} (${when})?`, dd.join('; '), 'game.dd', { accept: dd.flatMap((n) => players.find((p) => p.name === n)?.aliases ?? []), tags: ['games', 'boxscore'] });
      const starters = g.boxScore.filter((l) => l.started).map((l) => players.find((p) => p.id === l.playerId)?.name).filter(Boolean) as string[];
      if (starters.length === 5) add('starters', `Who were Duke's five starters ${vs} (${when})?`, starters.join('; '), 'game.starters', { tags: ['games', 'boxscore'] });
    }
  }

  // Team-level computed cards
  const regular = played.filter((g) => g.type === 'regular');
  if (regular.length) {
    const w = regular.filter((g) => g.result === 'W').length;
    const last = regular[regular.length - 1];
    cards.push({ id: 'team.record', kind: 'game', category: 'games', prompt: `What is Duke's overall record through the ${last.opponent} game (${fmtDate(last.date, { month: 'short', day: 'numeric' })})?`, answer: `${w}–${regular.length - w}`, accept: [`${w}-${regular.length - w}`], field: 'game.record', tags: ['games', 'team'] });
    const losses = regular.filter((g) => g.result === 'L');
    if (losses.length) cards.push({ id: 'team.losses', kind: 'game', category: 'games', prompt: 'Which teams have beaten Duke this season?', answer: losses.map((g) => g.opponent).join('; '), field: 'game.losses', tags: ['games', 'team'] });
    const big = [...regular].filter((g) => g.result === 'W').sort((a, b) => (b.dukeScore! - b.oppScore!) - (a.dukeScore! - a.oppScore!))[0];
    if (big) cards.push({ id: 'team.bigwin', kind: 'game', category: 'games', prompt: "What is Duke's largest margin of victory this season (and vs. whom)?", answer: `${big.dukeScore! - big.oppScore!} vs. ${big.opponent} (${big.dukeScore}–${big.oppScore})`, accept: [String(big.dukeScore! - big.oppScore!), big.opponent], field: 'game.bigwin', tags: ['games', 'team'] });
    const most = [...played].filter((g) => g.dukeScore != null).sort((a, b) => b.dukeScore! - a.dukeScore!)[0];
    if (most) cards.push({ id: 'team.mostpts', kind: 'game', category: 'games', prompt: 'What is the most points Duke has scored in a game this season (incl. exhibitions), and vs. whom?', answer: `${most.dukeScore} vs. ${most.opponent}`, accept: [String(most.dukeScore), most.opponent], field: 'game.mostpts', tags: ['games', 'team'] });
  }

  // Birthday superlatives
  const born = players.map((p) => ({ p, t: Date.parse(String(p.categories.basic.dob.value ?? '')) })).filter((x) => !Number.isNaN(x.t)).sort((a, b) => a.t - b.t);
  if (born.length >= 3) {
    const bd = (x: { p: Player }) => String(x.p.categories.basic.dob.value);
    const bc = (id: string, prompt: string, x: { p: Player }, others: { p: Player }[]) => cards.push({ id, kind: 'reverse', category: 'basic', prompt, answer: x.p.name, detail: bd(x), accept: x.p.aliases, playerId: x.p.id, field: 'player', distractors: others.map((o) => o.p.name), tags: ['basic', 'birthday'] });
    bc('bday.oldest', 'Who is the oldest player on the roster (with a published birthday)?', born[0], born.slice(1, 6));
    bc('bday.youngest', 'Who is the youngest player on the roster?', born[born.length - 1], born.slice(-6, -1));
    const md = (x: { t: number }) => new Date(x.t).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
    const tenting = born.filter((x) => { const d = new Date(x.t); const m = d.getMonth(); return m === 0 || m === 11 || m === 1 || m === 2; });
    if (tenting.length) cards.push({ id: 'bday.season', kind: 'fact', category: 'basic', prompt: 'Which Blue Devils have birthdays between December and March (tenting season)?', answer: tenting.map((x) => `${x.p.name} (${md(x)})`).join('; '), field: 'bday.list', tags: ['basic', 'birthday'] });
  }

  // ── 4. Staff cards ──
  const roleCounts = ds.staff.reduce<Record<string, number>>((m, s) => ({ ...m, [s.role]: (m[s.role] ?? 0) + 1 }), {});
  for (const s of ds.staff) {
    cards.push({ id: `st.${s.id}.role`, kind: 'staff', category: 'staff', prompt: `What is ${s.name}'s role on Duke's staff?`, answer: s.role, field: 'staff.role', tags: ['staff'] });
    if (roleCounts[s.role] === 1) cards.push({ id: `st.${s.id}.who`, kind: 'staff', category: 'staff', prompt: `Who is Duke's ${s.role}?`, answer: s.name, accept: s.aliases, field: 'staff.name', tags: ['staff'] });
    for (const [k, fact] of Object.entries(s.facts)) {
      if (isEmpty(fact.value)) continue;
      cards.push({ id: `st.${s.id}.${k}`, kind: 'staff', category: 'staff', prompt: `${s.name} (${s.role}) — ${STAFF_FIELD_LABELS[k] ?? k}?`, answer: formatValue(fact.value), field: `staff.${k}`, tags: ['staff'], needsVerification: fact.needsVerification });
    }
  }
  if (ds.staff.length) cards.push({ id: 'st.assistants', kind: 'staff', category: 'staff', prompt: "Name Duke's assistant coaches (not counting the associate head coach).", answer: ds.staff.filter((s) => s.role === 'Assistant Coach').map((s) => s.name).join('; '), field: 'staff.list', tags: ['staff'] });

  // ── 5. Media library ("Q || A" facts) ──
  for (const [coll, cat] of Object.entries(MEDIA_CATEGORY) as [keyof typeof MEDIA_CATEGORY, string][]) {
    for (const entry of ds.media[coll] ?? []) {
      (entry.facts ?? []).forEach((fx, i) => {
        const [q, a] = fx.split('||').map((x) => x.trim());
        if (!q || !a) return;
        const pid = entry.playerIds?.[0];
        cards.push({ id: `m.${entry.id}.${i}`, kind: 'media', category: cat, prompt: `[${entry.title}] ${q}`, answer: a, playerId: pid, field: `media.${cat}`, tags: [cat, 'deepcut', 'media'], needsVerification: entry.needsVerification });
      });
    }
  }

  // ── 6. Custom cards ──
  for (const c of ds.questions.custom) {
    cards.push({ id: `c.${c.id}`, kind: 'custom', category: c.category, prompt: c.prompt, answer: c.answer, playerId: c.playerId, field: `custom.${c.category}`, tags: ['custom', c.category, ...(c.tags ?? [])] });
  }

  return cards;
}
