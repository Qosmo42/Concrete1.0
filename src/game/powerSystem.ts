/**
 * Authoritative rules for the tome power system. Every grant (UI purchase, story reward,
 * save load) goes through these functions. Invalid actions change nothing and cost nothing.
 */
import {
  HYBRIDS,
  HYBRID_INDEX,
  Kit,
  NODE_INDEX,
  Passives,
  RANK_COST,
  StrainId,
  TOME_INDEX,
  TOMES,
  TomeId,
} from '../data/tomes';
import { PlayerProgression, PowerState, SkillRanks } from '../types/game';

export const MAX_TOMES = 3;
export const LOADOUT_SIZE = 4;
export const HYBRID_COST = 2;

export const TOME_SLOT_RULES = [
  { chapters: 0, level: 1 },
  { chapters: 1, level: 5 },
  { chapters: 3, level: 14 },
] as const;

export const RANK_RULES: Record<2 | 3 | 4 | 5, { chapters: number; level: number }> = {
  2: { chapters: 0, level: 1 },
  3: { chapters: 1, level: 5 },
  4: { chapters: 2, level: 10 },
  5: { chapters: 4, level: 18 },
};

export type Result = { ok: true; prog: PlayerProgression; message?: string } | { ok: false; error: string };

export function emptyPowers(): PowerState {
  return {
    origin: null,
    tomes: [],
    nodes: [],
    hybrids: [],
    discovered: [],
    loadout: [null, null, null, null],
    slotsAnnounced: 1,
  };
}

function reqText(r: { chapters: number; level: number }): string {
  const parts: string[] = [];
  if (r.chapters > 0) parts.push(`finish Ch. ${r.chapters}`);
  if (r.level > 1) parts.push(`reach Lv ${r.level}`);
  return parts.join(' + ');
}

function meets(prog: PlayerProgression, r: { chapters: number; level: number }): boolean {
  return prog.completedMainChapters >= r.chapters && prog.level >= r.level;
}

/** How many tome slots are open (1-3). */
export function openSlots(prog: PlayerProgression): number {
  let n = 0;
  for (const r of TOME_SLOT_RULES) if (meets(prog, r)) n++;
  return Math.max(1, n);
}

export function slotRequirementText(slotIndex: number): string {
  return reqText(TOME_SLOT_RULES[slotIndex]);
}

export function isRankOpen(prog: PlayerProgression, rank: number): boolean {
  if (rank <= 1) return true;
  return meets(prog, RANK_RULES[rank as 2 | 3 | 4 | 5]);
}

export function rankRequirementText(rank: number): string {
  if (rank <= 1) return '';
  return reqText(RANK_RULES[rank as 2 | 3 | 4 | 5]);
}

export function nodeCost(nodeId: string): number {
  const info = NODE_INDEX[nodeId];
  return info ? RANK_COST[info.rank] : 0;
}

export function spentPoints(p: PowerState): number {
  let total = 0;
  for (const id of p.nodes) total += nodeCost(id);
  for (const id of p.hybrids) total += HYBRID_INDEX[id] ? HYBRID_COST : 0;
  return total;
}

// ---------------------------------------------------------------------------
// Tomes
// ---------------------------------------------------------------------------

export type TomeStatus = 'learned' | 'available' | 'discovered' | 'locked' | 'soon';

export function tomeStatus(prog: PlayerProgression, id: TomeId): { status: TomeStatus; reason: string } {
  const p = prog.powers;
  const t = TOME_INDEX[id];
  if (!t) return { status: 'locked', reason: 'Unknown tome' };
  if (p.tomes.includes(id)) return { status: 'learned', reason: 'Learned' };
  if (!t.available) return { status: 'soon', reason: 'Coming soon' };
  if (p.tomes.length >= MAX_TOMES) return { status: 'locked', reason: 'All 3 tome slots are full' };
  if (!p.discovered.includes(id)) return { status: 'locked', reason: 'Not discovered yet' };
  const slots = openSlots(prog);
  if (p.tomes.length >= slots) {
    return { status: 'discovered', reason: `Next slot: ${slotRequirementText(p.tomes.length)}` };
  }
  return { status: 'available', reason: 'Ready to learn' };
}

/** Learn a tome: fills a slot permanently and grants its foundation for free. */
export function learnTome(prog: PlayerProgression, id: TomeId, isOriginChoice = false): Result {
  const p = prog.powers;
  const t = TOME_INDEX[id];
  if (!t || !t.available || !t.foundation) return { ok: false, error: 'That tome is not available yet' };
  if (p.tomes.includes(id)) return { ok: false, error: 'Already learned' };
  if (p.tomes.length >= MAX_TOMES) return { ok: false, error: 'You can only ever learn 3 tomes' };
  if (isOriginChoice) {
    if (p.tomes.length > 0) return { ok: false, error: 'Origin tome already chosen' };
    if (!p.origin || t.strain !== p.origin) return { ok: false, error: 'Starter tome must come from your strain' };
  } else {
    if (!p.discovered.includes(id)) return { ok: false, error: 'Not discovered yet' };
    if (p.tomes.length >= openSlots(prog)) return { ok: false, error: `Next slot opens: ${slotRequirementText(p.tomes.length)}` };
  }
  const powers: PowerState = {
    ...p,
    tomes: [...p.tomes, id],
    nodes: [...p.nodes, t.foundation.id],
  };
  const next = { ...prog, powers: autoEquip(powers) };
  return { ok: true, prog: next, message: `${t.name} learned` };
}

/** Discover tomes (story events). Never consumes a slot. */
export function discoverTomes(prog: PlayerProgression, ids: TomeId[]): PlayerProgression {
  const set = new Set(prog.powers.discovered);
  for (const id of ids) if (TOME_INDEX[id]?.available) set.add(id);
  if (set.size === prog.powers.discovered.length) return prog;
  return { ...prog, powers: { ...prog.powers, discovered: [...set] } };
}

export function chooseOrigin(prog: PlayerProgression, strain: StrainId, starter: TomeId): Result {
  const base: PlayerProgression = {
    ...prog,
    powers: {
      ...emptyPowers(),
      origin: strain,
      discovered: TOMES.filter((t) => t.strain === strain && t.available).map((t) => t.id),
    },
  };
  return learnTome(base, starter, true);
}

// ---------------------------------------------------------------------------
// Nodes
// ---------------------------------------------------------------------------

export type NodeState = 'learned' | 'available' | 'locked';

export function nodeState(prog: PlayerProgression, nodeId: string): { state: NodeState; reason: string } {
  const p = prog.powers;
  const info = NODE_INDEX[nodeId];
  if (!info) return { state: 'locked', reason: 'Unknown power' };
  if (p.nodes.includes(nodeId)) return { state: 'learned', reason: 'Learned' };
  if (!p.tomes.includes(info.tome.id)) return { state: 'locked', reason: `Learn the ${info.tome.name} tome first` };
  if (info.prereq && !p.nodes.includes(info.prereq)) {
    return { state: 'locked', reason: `Needs ${NODE_INDEX[info.prereq]?.node.name ?? info.prereq}` };
  }
  if (!isRankOpen(prog, info.rank)) return { state: 'locked', reason: `Opens: ${rankRequirementText(info.rank)}` };
  const cost = RANK_COST[info.rank];
  if (prog.skillPoints < cost) return { state: 'locked', reason: `Needs ${cost} point${cost > 1 ? 's' : ''}` };
  return { state: 'available', reason: `${cost} point${cost > 1 ? 's' : ''}` };
}

/** Atomic purchase: validate everything first, then spend and grant. */
export function learnNode(prog: PlayerProgression, nodeId: string): Result {
  const st = nodeState(prog, nodeId);
  if (st.state !== 'available') return { ok: false, error: st.reason };
  const cost = nodeCost(nodeId);
  const powers: PowerState = { ...prog.powers, nodes: [...prog.powers.nodes, nodeId] };
  const next = { ...prog, skillPoints: prog.skillPoints - cost, powers: autoEquip(powers) };
  return { ok: true, prog: next, message: `${NODE_INDEX[nodeId].node.name} unlocked` };
}

// ---------------------------------------------------------------------------
// Hybrids
// ---------------------------------------------------------------------------

export function hybridState(prog: PlayerProgression, id: string): { state: NodeState | 'hidden'; reason: string } {
  const h = HYBRID_INDEX[id];
  const p = prog.powers;
  if (!h) return { state: 'hidden', reason: 'Unknown' };
  if (p.hybrids.includes(id)) return { state: 'learned', reason: 'Learned' };
  if (!h.tomes.every((t) => p.tomes.includes(t))) return { state: 'hidden', reason: `Needs ${h.tomes.map((t) => TOME_INDEX[t].name).join(' + ')}` };
  const missing = h.requires.find((any) => !any.some((nid) => p.nodes.includes(nid)));
  if (missing) return { state: 'locked', reason: `Needs ${missing.map((nid) => NODE_INDEX[nid]?.node.name).join(' or ')}` };
  if (prog.skillPoints < HYBRID_COST) return { state: 'locked', reason: `Needs ${HYBRID_COST} points` };
  return { state: 'available', reason: `${HYBRID_COST} points` };
}

export function learnHybrid(prog: PlayerProgression, id: string): Result {
  const st = hybridState(prog, id);
  if (st.state !== 'available') return { ok: false, error: st.reason };
  const powers: PowerState = { ...prog.powers, hybrids: [...prog.powers.hybrids, id] };
  return { ok: true, prog: { ...prog, skillPoints: prog.skillPoints - HYBRID_COST, powers: autoEquip(powers) }, message: `${HYBRID_INDEX[id].name} unlocked` };
}

// ---------------------------------------------------------------------------
// Reconcile / respec / save validation
// ---------------------------------------------------------------------------

/**
 * Removes anything invalid (unknown ids, 4th tome, nodes without their tome or prerequisite,
 * hybrids without parents), refunds their points and cleans the loadout.
 * Used on save load and after respec.
 */
export function reconcile(prog: PlayerProgression): PlayerProgression {
  const raw = prog.powers ?? emptyPowers();
  let refund = 0;
  const tomes: TomeId[] = [];
  for (const t of raw.tomes ?? []) {
    if (TOME_INDEX[t]?.available && !tomes.includes(t) && tomes.length < MAX_TOMES) tomes.push(t);
  }
  const keep = new Set<string>();
  // foundations of learned tomes are always owned
  for (const t of tomes) keep.add(TOME_INDEX[t].foundation!.id);
  const wanted = (raw.nodes ?? []).filter((id) => NODE_INDEX[id]);
  // sort by rank so prerequisites are checked in order
  wanted.sort((a, b) => NODE_INDEX[a].rank - NODE_INDEX[b].rank);
  for (const id of wanted) {
    const info = NODE_INDEX[id];
    if (keep.has(id)) continue;
    const ok = tomes.includes(info.tome.id) && (!info.prereq || keep.has(info.prereq));
    if (ok) keep.add(id);
    else refund += RANK_COST[info.rank];
  }
  for (const id of raw.nodes ?? []) if (!NODE_INDEX[id]) refund += 0;
  const hybrids: string[] = [];
  for (const id of raw.hybrids ?? []) {
    const h = HYBRID_INDEX[id];
    if (!h) continue;
    const ok = h.tomes.every((t) => tomes.includes(t)) && h.requires.every((any) => any.some((nid) => keep.has(nid)));
    if (ok && !hybrids.includes(id)) hybrids.push(id);
    else refund += HYBRID_COST;
  }
  const discovered = [...new Set([...(raw.discovered ?? []), ...tomes])].filter((t) => TOME_INDEX[t]?.available);
  const powers: PowerState = {
    origin: raw.origin ?? null,
    tomes,
    nodes: [...keep],
    hybrids,
    discovered,
    loadout: [...(raw.loadout ?? [])].slice(0, LOADOUT_SIZE),
    slotsAnnounced: Math.max(1, raw.slotsAnnounced ?? 1),
  };
  while (powers.loadout.length < LOADOUT_SIZE) powers.loadout.push(null);
  const kit = compileKit({ ...prog, powers });
  powers.loadout = powers.loadout.map((id) => (id && kit.actives[id] ? id : null));
  return { ...prog, skillPoints: Math.max(0, prog.skillPoints) + refund, powers: autoEquip(powers) };
}

export function respecCost(prog: PlayerProgression): number {
  return 50 * prog.level;
}

/** Refund every bought node and hybrid. Tomes stay (they are permanent). */
export function respec(prog: PlayerProgression, safe: boolean): Result {
  if (!safe) return { ok: false, error: 'Finish your current mission or crime first' };
  const cost = respecCost(prog);
  if (prog.money < cost) return { ok: false, error: `Needs $${cost}` };
  const spent = spentPoints(prog.powers);
  const foundations = prog.powers.tomes.map((t) => TOME_INDEX[t].foundation!.id);
  const foundationCost = foundations.reduce((s, id) => s + nodeCost(id), 0);
  const powers: PowerState = {
    ...prog.powers,
    nodes: foundations,
    hybrids: [],
    loadout: [null, null, null, null],
  };
  return {
    ok: true,
    prog: { ...prog, money: prog.money - cost, skillPoints: prog.skillPoints + spent - foundationCost, powers: autoEquip(powers) },
    message: 'Points refunded',
  };
}

// ---------------------------------------------------------------------------
// Loadout
// ---------------------------------------------------------------------------

/** Puts newly gained actives into empty slots; drops actives that no longer exist. */
export function autoEquip(p: PowerState): PowerState {
  const kit = compileKitFromPowers(p, null);
  const loadout = [...p.loadout];
  while (loadout.length < LOADOUT_SIZE) loadout.push(null);
  for (let i = 0; i < loadout.length; i++) if (loadout[i] && !kit.actives[loadout[i]!]) loadout[i] = null;
  for (const id of Object.keys(kit.actives)) {
    if (loadout.includes(id)) continue;
    const free = loadout.indexOf(null);
    if (free < 0) break;
    loadout[free] = id;
  }
  return { ...p, loadout };
}

export function equip(prog: PlayerProgression, slot: number, activeId: string | null): Result {
  if (slot < 0 || slot >= LOADOUT_SIZE) return { ok: false, error: 'Bad slot' };
  const kit = compileKit(prog);
  if (activeId && !kit.actives[activeId]) return { ok: false, error: 'Power not learned' };
  const loadout = [...prog.powers.loadout];
  const existing = activeId ? loadout.indexOf(activeId) : -1;
  if (existing >= 0) loadout[existing] = loadout[slot];
  loadout[slot] = activeId;
  return { ok: true, prog: { ...prog, powers: { ...prog.powers, loadout } } };
}

// ---------------------------------------------------------------------------
// Kit compile
// ---------------------------------------------------------------------------

export function defaultPassives(): Passives {
  return {
    meleeMul: 1,
    meleeRange: 0,
    propMul: 1,
    meleeStatus: {},
    finisherStatus: {},
    finisherStun: 0,
    shatterMul: 2,
    shatterAny: false,
    frostExecute: false,
    canFreeze: false,
    dr: 0,
    hpBonus: 0,
    energyBonus: 0,
    hpRegen: 0,
    energyRegenMul: 1,
    jumpMul: 1,
    doubleJump: false,
    hover: false,
    canFly: false,
    flySpeedMul: 1,
    flightDrainMul: 1,
    airDash: false,
    aerialPursuit: false,
    airMeleeMul: 1,
    landingShock: 0,
    controlledLanding: false,
    evasiveFlight: false,
    skyGuardian: false,
    dashCdMul: 1,
    flameDash: false,
    flowStep: false,
    liftClass: 0,
    auraDps: 0,
    auraRadius: 0,
    combustion: false,
    spreadFlames: false,
    forceCatch: false,
    repulse: false,
    energyCatch: false,
    capacitor: false,
    reactor: false,
    disarm: false,
    neuralDisrupt: false,
    compulsion: false,
    turncoat: false,
    commandRangeMul: 1,
    commandCdMul: 1,
    terrorGrip: false,
    fearMul: 1,
    iceArmorChill: 0,
    shieldBreakNova: false,
    shieldEnergyRegen: false,
    wetOnShieldHit: false,
    shatterPunch: false,
    meteorSlam: false,
    possessedMul: 2,
    possessionMax: 1,
    exposedWhilePossessing: false,
    gateHeal: false,
    gateBlast: false,
    gateHaste: false,
    phaseEscape: false,
    blinkShock: false,
    steam: false,
  };
}

function compileKitFromPowers(p: PowerState, origin: StrainId | null): Kit {
  const kit: Kit = { actives: {}, passives: defaultPassives() };
  const owned = p.nodes.filter((id) => NODE_INDEX[id] && p.tomes.includes(NODE_INDEX[id].tome.id));
  // foundations first, then by rank, so upgrades always find their active
  owned.sort((a, b) => NODE_INDEX[a].rank - NODE_INDEX[b].rank);
  for (const id of owned) NODE_INDEX[id].node.apply(kit);
  for (const id of p.hybrids) HYBRID_INDEX[id]?.apply(kit);
  for (const a of Object.values(kit.actives)) {
    const strain = TOME_INDEX[a.tome]?.strain;
    a.potency = origin && strain === origin ? 1.1 : 1;
    if (a.kind === 'command') {
      a.range *= kit.passives.commandRangeMul;
      a.cd *= kit.passives.commandCdMul;
    }
    if (a.status.fear) a.status.fear = a.status.fear + (kit.passives.fearMul > 1 ? 2 : 0);
    if (a.status.fear && kit.passives.fearMul > 1 && a.kind === 'nova') a.radius *= kit.passives.fearMul;
  }
  return kit;
}

export function compileKit(prog: PlayerProgression): Kit {
  return compileKitFromPowers(prog.powers ?? emptyPowers(), prog.powers?.origin ?? null);
}

// ---------------------------------------------------------------------------
// Hints, visuals, migration
// ---------------------------------------------------------------------------

export function nextUnlockHint(prog: PlayerProgression): string {
  const slots = openSlots(prog);
  if (slots < 3) {
    const nextSlot = TOME_SLOT_RULES[slots];
    const nextRank = ([3, 4, 5] as const).find((r) => !isRankOpen(prog, r));
    if (nextRank && RANK_RULES[nextRank].level < nextSlot.level) return `Rank ${['', 'I', 'II', 'III', 'IV', 'V'][nextRank]}: ${rankRequirementText(nextRank)}`;
    return `Tome slot ${slots + 1}: ${slotRequirementText(slots)}`;
  }
  const r = ([3, 4, 5] as const).find((x) => !isRankOpen(prog, x));
  return r ? `Rank ${['', 'I', 'II', 'III', 'IV', 'V'][r]}: ${rankRequirementText(r)}` : 'All ranks open';
}

/** Maps the build to the old visual attachment keys used by heroBuilder. */
export function visualRanks(prog: PlayerProgression): SkillRanks {
  const p = prog.powers ?? emptyPowers();
  const has = (id: string) => p.nodes.includes(id);
  const count = (prefix: string) => p.nodes.filter((id) => id.startsWith(prefix)).length;
  const r: SkillRanks = {};
  if (!prog.prologueDone || p.tomes.length === 0) return r;
  r.genesis_core = 1;
  const mightN = count('might_');
  if (mightN) r.jug_strength = Math.min(3, Math.ceil(mightN / 3));
  if (has('might_b4')) r.jug_slam = 1;
  if (has('might_a5') || has('might_b5') || has('might_c5')) r.jug_colossus = 1;
  if (has('frost_b2') || has('energy_b2') || has('tk_c3') || has('water_c2')) r.jug_resilience = 2;
  const flightN = count('flight_');
  if (flightN) r.str_flight = has('flight_a5') ? 3 : has('flight_a3') ? 2 : 1;
  if (has('flight_b2')) r.str_velocity = 1;
  const spaceN = count('space_');
  if (spaceN) r.str_teleport = Math.min(3, Math.ceil(spaceN / 3));
  if (has('space_a5') || has('space_c5')) r.str_quantum = 1;
  if (has('energy_c3')) r.str_capacitor = 1;
  if (p.tomes.includes('fire') || p.tomes.includes('energy')) r.sol_flare = 1;
  if (has('fire_a5') || has('fire_b5')) r.sol_inferno = 2;
  if (p.tomes.includes('energy') || p.tomes.includes('telekinesis') || p.tomes.includes('domination')) r.sol_conduit = 1;
  if (has('water_a2')) r.sol_mending = 1;
  if (has('fire_c5')) r.sol_phoenix = 1;
  if (p.hybrids.includes('hy_meteor_slam')) r.syn_meteor_drop = 1;
  if (p.hybrids.includes('hy_rift_grasp')) r.syn_searing_blink = 1;
  return r;
}

/** Old (v4) saves used three fixed strains. Map them and refund every spent point. */
export function migrateLegacyPowers(prog: PlayerProgression, legacyStrain: string | undefined): PlayerProgression {
  const map: Record<string, { strain: StrainId; tome: TomeId }> = {
    juggernaut: { strain: 'physical', tome: 'might' },
    stratos: { strain: 'magic', tome: 'space' },
    solaris: { strain: 'elemental', tome: 'fire' },
  };
  const earned = 1 + (prog.level - 1) + prog.completedMainChapters;
  let next: PlayerProgression = { ...prog, skillPoints: earned, powers: emptyPowers() };
  if (prog.prologueDone) {
    const m = map[legacyStrain ?? ''] ?? map.juggernaut;
    const res = chooseOrigin(next, m.strain, m.tome);
    if (res.ok) next = res.prog;
  }
  return next;
}

export function allHybrids() {
  return HYBRIDS;
}

/** Which of Astra's add-on pieces the hero wears for this build (ids from heroModel ATTACHMENTS). */
export function heroAttachments(prog: PlayerProgression): string[] {
  const p = prog.powers ?? emptyPowers();
  if (!prog.prologueDone || p.tomes.length === 0) return [];
  const has = (id: string) => p.nodes.includes(id);
  const out = new Set<string>();
  for (const t of p.tomes) {
    if (t === 'might') out.add('gauntlets');
    if (t === 'flight') out.add('ankle_fins');
    if (t === 'fire') out.add('flare_orbs');
    if (t === 'frost') out.add('shards');
    if (t === 'water') out.add('collar');
    if (t === 'lightning') out.add('conduits');
    if (t === 'earth') out.add('gauntlets');
    if (t === 'storms') out.add('ankle_fins');
    if (t === 'energy') out.add('conduits');
    if (t === 'space') out.add('phase_blades');
    if (t === 'telekinesis') out.add('visor');
    if (t === 'domination') out.add('halo');
  }
  if (p.nodes.filter((id) => id.startsWith('might_')).length >= 5) out.add('pauldrons');
  if (has('might_a5') || has('might_b5')) out.add('titan_reactors');
  if (has('might_c5')) out.add('exoframe');
  if (has('flight_a3')) out.add('wings_aero');
  if (has('flight_b2')) out.add('jetpack');
  if (has('fire_c5') || has('fire_a5')) out.add('ember_wings');
  if (has('energy_b2')) out.add('collar');
  // wings: never two pairs
  if (out.has('ember_wings')) out.delete('wings_aero');
  return [...out];
}
