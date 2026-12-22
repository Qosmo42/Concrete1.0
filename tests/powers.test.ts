/**
 * Power-system acceptance tests (brief section 14). Run: bun test tests/
 */
import { describe, expect, test } from 'bun:test';
import { NODE_INDEX, TOMES } from '../src/data/tomes';
import {
  chooseOrigin,
  compileKit,
  discoverTomes,
  emptyPowers,
  learnHybrid,
  learnNode,
  learnTome,
  migrateLegacyPowers,
  openSlots,
  reconcile,
  respec,
  spentPoints,
} from '../src/game/powerSystem';
import { PlayerProgression } from '../src/types/game';

function base(over: Partial<PlayerProgression> = {}): PlayerProgression {
  return {
    heroProfile: { name: 'T', origin: 'street', build: 'athletic', skinTone: '#fff', hairColor: '#000', starterAccent: '#fff' },
    level: 1,
    xp: 0,
    xpToNext: 100,
    skillPoints: 0,
    money: 10000,
    skillRanks: {},
    powers: emptyPowers(),
    ownedCosmetics: [],
    equippedCosmetics: { suit: '', headgear: '', backgear: '', aura: '' },
    prologueDone: true,
    saveVersion: 5,
    crimesStopped: 0,
    trust: 50,
    fear: 10,
    completedMainChapters: 0,
    completedQuestIds: [],
    visitedDistricts: [],
    totalDestroyedProps: 0,
    totalEnemiesDefeated: 0,
    ...over,
  };
}

const ok = (r: ReturnType<typeof learnTome>) => {
  if (!r.ok) throw new Error(r.error);
  return r.prog;
};
const ALL = TOMES.filter((t) => t.available).map((t) => t.id);

function threeTomeHero(): PlayerProgression {
  let p = ok(chooseOrigin(base({ level: 20, completedMainChapters: 4, skillPoints: 40 }), 'physical', 'might'));
  p = discoverTomes(p, ALL);
  p = ok(learnTome(p, 'frost'));
  p = ok(learnTome(p, 'flight'));
  return p;
}

describe('tomes', () => {
  test('origin starter must come from the chosen strain', () => {
    expect(chooseOrigin(base(), 'physical', 'frost').ok).toBe(false);
    const p = ok(chooseOrigin(base(), 'physical', 'might'));
    expect(p.powers.tomes).toEqual(['might']);
    expect(p.powers.nodes).toContain('might_f');
    expect(compileKit(p).actives.power_punch).toBeDefined();
  });

  test('slots open with progression, later tomes can be any strain', () => {
    let p = ok(chooseOrigin(base(), 'physical', 'might'));
    p = discoverTomes(p, ALL);
    expect(learnTome(p, 'frost').ok).toBe(false); // slot 2 closed
    p = { ...p, level: 5, completedMainChapters: 1 };
    expect(openSlots(p)).toBe(2);
    p = ok(learnTome(p, 'telekinesis'));
    expect(p.powers.tomes).toEqual(['might', 'telekinesis']);
  });

  test('a fourth tome is rejected everywhere', () => {
    const p = threeTomeHero();
    const r = learnTome(p, 'space');
    expect(r.ok).toBe(false);
    // discovering does not consume or replace a slot
    const d = discoverTomes(p, ['space']);
    expect(d.powers.tomes).toEqual(['might', 'frost', 'flight']);
    // tampered save with 4 tomes is trimmed on load
    const tampered = { ...p, powers: { ...p.powers, tomes: [...p.powers.tomes, 'space' as const], nodes: [...p.powers.nodes, 'space_f'] } };
    const fixed = reconcile(tampered);
    expect(fixed.powers.tomes.length).toBe(3);
    expect(fixed.powers.nodes).not.toContain('space_f');
  });
});

describe('nodes', () => {
  test('invalid purchases cost nothing', () => {
    const p = threeTomeHero();
    const before = p.skillPoints;
    expect(learnNode(p, 'might_a3').ok).toBe(false); // missing prerequisite
    expect(learnNode(p, 'space_a2').ok).toBe(false); // tome not learned
    expect(learnNode(p, 'nope').ok).toBe(false);
    expect(learnNode({ ...p, skillPoints: 0 }, 'might_a2').ok).toBe(false);
    expect(p.skillPoints).toBe(before);
  });

  test('rank gates follow the story', () => {
    let p = ok(chooseOrigin(base({ skillPoints: 20 }), 'physical', 'might'));
    p = ok(learnNode(p, 'might_a2'));
    expect(learnNode(p, 'might_a3').ok).toBe(false); // rank III needs Ch1 + Lv5
    p = { ...p, level: 5, completedMainChapters: 1 };
    expect(learnNode(p, 'might_a3').ok).toBe(true);
  });

  test('Might really changes melee, Flight rank III really enables flying', () => {
    let p = threeTomeHero();
    const k0 = compileKit(p);
    p = ok(learnNode(p, 'might_a2'));
    expect(compileKit(p).actives.power_punch.dmg).toBeGreaterThan(k0.actives.power_punch.dmg);
    expect(k0.passives.canFly).toBe(false);
    p = ok(learnNode(p, 'flight_a2'));
    expect(compileKit(p).passives.canFly).toBe(false);
    p = ok(learnNode(p, 'flight_a3'));
    expect(compileKit(p).passives.canFly).toBe(true);
  });

  test('every node changes the compiled kit (no fake powers)', () => {
    for (const [id, info] of Object.entries(NODE_INDEX)) {
      if (info.rank === 1) continue;
      let p = ok(chooseOrigin(base({ level: 30, completedMainChapters: 6, skillPoints: 99 }), info.tome.strain, TOMES.find((t) => t.strain === info.tome.strain && t.available)!.id));
      p = discoverTomes(p, ALL);
      if (!p.powers.tomes.includes(info.tome.id)) p = ok(learnTome(p, info.tome.id));
      // buy the chain up to (not including) the node
      const chain: string[] = [];
      let cur = info.prereq;
      while (cur && NODE_INDEX[cur].rank > 1) {
        chain.unshift(cur);
        cur = NODE_INDEX[cur].prereq;
      }
      for (const c of chain) p = ok(learnNode(p, c));
      const before = JSON.stringify(compileKit(p));
      p = ok(learnNode(p, id));
      expect({ id, changed: JSON.stringify(compileKit(p)) !== before }).toEqual({ id, changed: true });
    }
  });
});

describe('hybrids and respec', () => {
  test('Might + Frost hybrid needs both nodes and is lost on respec with full refund', () => {
    let p = threeTomeHero();
    expect(learnHybrid(p, 'hy_shatter_punch').ok).toBe(false);
    p = ok(learnNode(p, 'might_a2'));
    p = ok(learnNode(p, 'frost_a2'));
    p = ok(learnHybrid(p, 'hy_shatter_punch'));
    expect(compileKit(p).passives.shatterPunch).toBe(true);
    const total = p.skillPoints + spentPoints(p.powers);
    const r = respec(p, true);
    if (!r.ok) throw new Error(r.error);
    expect(r.prog.powers.hybrids).toEqual([]);
    expect(compileKit(r.prog).passives.shatterPunch).toBe(false);
    expect(r.prog.skillPoints + spentPoints(r.prog.powers)).toBe(total);
    expect(r.prog.powers.tomes).toEqual(['might', 'frost', 'flight']);
  });

  test('respec refused during a mission', () => {
    expect(respec(threeTomeHero(), false).ok).toBe(false);
  });

  test('broken hybrid in a save is removed and refunded', () => {
    let p = threeTomeHero();
    p = { ...p, powers: { ...p.powers, hybrids: ['hy_shatter_punch'] } };
    const fixed = reconcile(p);
    expect(fixed.powers.hybrids).toEqual([]);
    expect(fixed.skillPoints).toBe(p.skillPoints + 2);
  });

  test('old v4 saves migrate with all points refunded', () => {
    const old = base({ level: 6, completedMainChapters: 2, skillPoints: 0 });
    const m = migrateLegacyPowers(old, 'solaris');
    expect(m.powers.tomes).toEqual(['fire']);
    expect(m.skillPoints).toBe(1 + 5 + 2);
  });

  test('loadout auto-fills with new actives and stays valid', () => {
    let p = threeTomeHero();
    expect(p.powers.loadout.filter(Boolean)).toContain('power_punch');
    p = ok(learnNode(p, 'might_b2'));
    p = ok(learnNode(p, 'might_b3'));
    expect(p.powers.loadout).toContain('hurl');
  });
});
