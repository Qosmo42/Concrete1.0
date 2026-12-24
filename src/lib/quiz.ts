// Builds mock-test questions: Multiple Choice, Fill-in-the-Blank, Stat Comparison, Matching.
import type { Card, Fact, Player, QuestionType, QuizQuestion } from '../types';
import { CATEGORIES } from './categories';
import { formatValue, isEmpty, sample, shuffle } from './format';
import { MIN_GP_FOR_STATS } from './generate';

export interface QuizOptions {
  count: number;
  types?: QuestionType[];
  /** Fraction mix; defaults to MC 50 / fill 25 / compare 15 / match 10. */
  mix?: Partial<Record<QuestionType, number>>;
  includeUnverified?: boolean;
}

const DEFAULT_MIX: Record<QuestionType, number> = { mc: 0.5, fill: 0.25, compare: 0.15, match: 0.1 };

/** Distractor pool keyed by card.field. */
function buildPools(all: Card[]): Map<string, string[]> {
  const m = new Map<string, Set<string>>();
  for (const c of all) {
    if (!c.field) continue;
    if (!m.has(c.field)) m.set(c.field, new Set());
    m.get(c.field)!.add(c.answer);
  }
  return new Map([...m].map(([k, v]) => [k, [...v]]));
}

export function makeChoices(card: Card, pools: Map<string, string[]>, allCards: Card[], playerNames: string[]): string[] | null {
  let pool = (card.distractors ?? []).concat(pools.get(card.field ?? '') ?? []);
  if (card.field === 'player') pool = pool.concat(playerNames);
  pool = [...new Set(pool)].filter((a) => a !== card.answer && a.length < 140);
  if (pool.length < 3) {
    // fall back to same category answers of similar length
    const extra = allCards.filter((c) => c.category === card.category && c.answer !== card.answer && c.answer.length < 140).map((c) => c.answer);
    pool = [...new Set(pool.concat(extra))];
  }
  if (pool.length < 3) return null;
  return shuffle([card.answer, ...sample(pool, 3)]);
}

function playerStat(p: Player, key: string): number | null {
  const f = (p.categories.seasonStats as unknown as Record<string, Fact>)[key];
  return typeof f?.value === 'number' ? f.value : null;
}

export function compareQuestions(players: Player[], n: number): QuizQuestion[] {
  const statFields = CATEGORIES.find((c) => c.key === 'seasonStats')!.fields.filter((f) => f.stat && f.key !== 'gp');
  const out: QuizQuestion[] = [];
  const gp = (p: Player) => playerStat(p, 'gp') ?? 0;
  for (let tries = 0; out.length < n && tries < n * 6; tries++) {
    const field = sample(statFields, 1)[0];
    const minGp = Math.max(field.stat!.minGp ?? 0, MIN_GP_FOR_STATS);
    const elig = players.filter((p) => gp(p) >= minGp && playerStat(p, field.key) != null);
    if (elig.length < 4) continue;
    const lower = !!field.stat!.lowerIsBetter;
    if (Math.random() < 0.5) {
      // "Who leads the team in X?" — 4 choices including the leader
      const sorted = [...elig].sort((a, b) => (lower ? 1 : -1) * ((playerStat(a, field.key) ?? 0) - (playerStat(b, field.key) ?? 0)));
      const leader = sorted[0];
      if (playerStat(sorted[1], field.key) === playerStat(leader, field.key)) continue;
      const choices = shuffle([leader, ...sample(sorted.slice(1, 7), 3)]).map((p) => p.name);
      out.push({ id: `cmp.lead.${field.key}.${tries}`, type: 'compare', category: 'seasonStats', prompt: `Who ${lower ? 'has the FEWEST' : 'leads Duke in'} ${field.stat!.abbr}${minGp > MIN_GP_FOR_STATS ? ` (min. ${minGp} GP)` : ''}?`, answer: leader.name, choices, playerId: leader.id });
    } else {
      const [a, b] = sample(elig, 2);
      const va = playerStat(a, field.key)!, vb = playerStat(b, field.key)!;
      if (va === vb) continue;
      const winner = (lower ? va < vb : va > vb) ? a : b;
      out.push({ id: `cmp.pair.${field.key}.${a.id}.${b.id}`, type: 'compare', category: 'seasonStats', prompt: `Who has ${lower ? 'FEWER' : 'more'} ${field.stat!.abbr}: ${a.name} or ${b.name}?`, answer: winner.name, choices: [a.name, b.name], playerId: winner.id });
    }
  }
  return out;
}

const MATCH_FIELDS: { cat: string; key: string; label: string }[] = CATEGORIES.flatMap((c) =>
  c.fields.filter((f) => f.match).map((f) => ({ cat: c.key, key: f.key, label: f.label })),
);

export function matchQuestions(players: Player[], n: number, includeUnverified = true): QuizQuestion[] {
  const out: QuizQuestion[] = [];
  for (let tries = 0; out.length < n && tries < n * 6; tries++) {
    const mf = sample(MATCH_FIELDS, 1)[0];
    const withVal = players.filter((p) => {
      const fact = (p.categories as unknown as Record<string, Record<string, Fact>>)[mf.cat][mf.key];
      return fact && !isEmpty(fact.value) && (includeUnverified || !fact.needsVerification);
    });
    const vals = new Map<string, string>();
    for (const p of shuffle(withVal)) {
      const v = formatValue((p.categories as unknown as Record<string, Record<string, Fact>>)[mf.cat][mf.key].value, mf.key);
      if (![...vals.values()].includes(v)) vals.set(p.name, v);
      if (vals.size === 4) break;
    }
    if (vals.size < 4) continue;
    const pairs = [...vals].map(([left, right]) => ({ left, right }));
    out.push({ id: `match.${mf.key}.${tries}`, type: 'match', category: mf.cat, prompt: `Match each player to his ${mf.label.toLowerCase()}.`, answer: pairs.map((p) => `${p.left} → ${p.right}`).join('; '), pairs });
  }
  return out;
}

export function cardToQuestion(card: Card, pools: Map<string, string[]>, all: Card[], names: string[], prefer: 'mc' | 'fill'): QuizQuestion {
  const fillable = card.answer.length <= 40;
  if (prefer === 'fill' && fillable) {
    return { id: `q.${card.id}`, type: 'fill', category: card.category, prompt: card.prompt, answer: card.answer, accept: card.accept, cardId: card.id, playerId: card.playerId };
  }
  const choices = makeChoices(card, pools, all, names);
  if (!choices) {
    return { id: `q.${card.id}`, type: 'fill', category: card.category, prompt: card.prompt, answer: card.answer, accept: card.accept, cardId: card.id, playerId: card.playerId };
  }
  return { id: `q.${card.id}`, type: 'mc', category: card.category, prompt: card.prompt, answer: card.answer, choices, cardId: card.id, playerId: card.playerId };
}

/** Build a mixed quiz from a card pool (already filtered by the caller). */
export function buildQuiz(cards: Card[], allCards: Card[], players: Player[], opts: QuizOptions): QuizQuestion[] {
  const types = opts.types ?? ['mc', 'fill', 'compare', 'match'];
  const mix = { ...DEFAULT_MIX, ...opts.mix };
  const total = types.reduce((s, t) => s + mix[t], 0) || 1;
  const want = (t: QuestionType) => (types.includes(t) ? Math.round((opts.count * mix[t]) / total) : 0);
  const pools = buildPools(allCards);
  const names = players.map((p) => p.name);
  const usable = cards.filter((c) => opts.includeUnverified !== false || !c.needsVerification);

  const out: QuizQuestion[] = [];
  out.push(...compareQuestions(players, want('compare')));
  out.push(...matchQuestions(players, want('match'), opts.includeUnverified !== false));
  const remaining = opts.count - out.length;
  const nFill = Math.min(want('fill'), remaining);
  const picked = sample(usable, remaining);
  picked.forEach((c, i) => {
    const prefer: 'mc' | 'fill' = !types.includes('mc') ? 'fill' : i < nFill && types.includes('fill') ? 'fill' : 'mc';
    out.push(cardToQuestion(c, pools, allCards, names, prefer));
  });
  return shuffle(out).slice(0, opts.count);
}

/** Rapid-fire quiz from cards only (no compare/match). */
export function buildCardQuiz(cards: Card[], allCards: Card[], players: Player[], count: number, fillRatio = 0.3): QuizQuestion[] {
  const pools = buildPools(allCards);
  const names = players.map((p) => p.name);
  return sample(cards, count).map((c) => cardToQuestion(c, pools, allCards, names, Math.random() < fillRatio ? 'fill' : 'mc'));
}
