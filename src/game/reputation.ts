import type { PlayerProgression } from '../types/game';

/**
 * Trust (what ordinary people think of you) and Fear (what criminals think).
 * Both run 0–100. Dialogue choices, crimes and collateral damage move them.
 */

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

export function applyRep(prog: PlayerProgression, d: { trust?: number; fear?: number }): PlayerProgression {
  if (!d.trust && !d.fear) return prog;
  return { ...prog, trust: clamp((prog.trust ?? 50) + (d.trust ?? 0)), fear: clamp((prog.fear ?? 10) + (d.fear ?? 0)) };
}

export function trustLabel(t: number): string {
  if (t >= 85) return 'Beloved';
  if (t >= 65) return 'Trusted';
  if (t >= 45) return 'Unsure';
  if (t >= 25) return 'Doubted';
  return 'Menace';
}

export function fearLabel(f: number): string {
  if (f >= 70) return 'Dreaded';
  if (f >= 45) return 'Feared';
  if (f >= 20) return 'Noticed';
  return 'Ignored';
}

/** Diner: the owner gives a trusted hero a discount. */
export function mealPrice(trust: number): number {
  return trust >= 65 ? 25 : 35;
}

/** Informant: talks cheaper to someone criminals fear. */
export function tipPrice(fear: number): number {
  return fear >= 45 ? 30 : 50;
}

/** Chance a civilian near you cheers (instead of just watching or running). */
export function cheerChance(trust: number): number {
  return Math.max(0.05, Math.min(0.95, (trust - 20) / 70));
}

/** Story-aware TV news. */
export function newsHeadlines(prog: PlayerProgression): [string, string][] {
  const t = prog.trust ?? 50;
  const f = prog.fear ?? 10;
  const ch = prog.completedMainChapters;
  const out: [string, string][] = [];
  if (!prog.prologueDone) {
    out.push(
      ['NMN NEWS', 'Genesis Lab to unveil “miracle” cell tech today'],
      ['HARBORFRONT', 'Third Vektor cargo theft this week. Police baffled'],
      ['WEATHER', 'Sunny, 24°. Perfect for a walk to work'],
      ['BUSINESS', 'Voss Dynamics stock hits record high'],
      ['CITY', 'Old Brick Quarter rents up 12%. Residents worried'],
    );
    return out;
  }
  out.push(['BREAKING', 'Blast at Genesis Lab. Witnesses describe a “glowing courier”']);
  if (ch >= 1) out.push(['OLD BRICK', 'Masked hero drives Vektor thugs from Bell’s Market']);
  if (ch >= 2) out.push(['MIDTOWN', 'Genesis Lab robbed. Voss Dynamics “deeply concerned”']);
  if (ch >= 3) out.push(['HARBORFRONT', 'Vektor’s Captain Sledge arrested at the docks']);
  if (t >= 65) out.push(['POLL', `${t}% of residents say the new hero makes them feel safer`]);
  else if (t < 35) out.push(['OPINION', 'Is the “hero” more dangerous than the criminals?']);
  else out.push(['POLL', 'City split on the masked vigilante. Who is under that mask?']);
  if (f >= 45) out.push(['CRIME', 'Street crime down. Gangs “scared to work” in hero’s areas']);
  out.push(['BUSINESS', 'Director Victor Voss pledges to “protect the city from mutants”']);
  return out;
}
