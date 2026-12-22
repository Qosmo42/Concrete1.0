import { SkillArchetype, SkillNode } from '../types/game';

export const ARCHETYPE_META: Record<
  SkillArchetype,
  { title: string; subtitle: string; accent: string }
> = {
  core: {
    title: 'Genesis Core',
    subtitle: 'Your awakened meta-human origin spark',
    accent: '#e2e8f0',
  },
  juggernaut: {
    title: 'Juggernaut',
    subtitle: 'Kinetic force, seismic demolition & Hulk-grade regeneration',
    accent: '#f59e0b',
  },
  stratos: {
    title: 'Stratos',
    subtitle: 'Supersonic velocity, free flight & spatial phase teleportation',
    accent: '#06b6d4',
  },
  solaris: {
    title: 'Solaris',
    subtitle: 'Primal fire burns, solar flares & biotic ally restoration',
    accent: '#ef4444',
  },
  synergy: {
    title: 'Cross-Archetype Synergy',
    subtitle: 'Hybrid mastery combining two evolved power branches',
    accent: '#a855f7',
  },
};

/**
 * Interactive 1000x620 Visual Node-Web Layout:
 * - Center Hub: (500, 310) Genesis Core (pre-unlocked Rank 1)
 * - Left-Top/Bottom Wing: Juggernaut (Amber)
 * - Top Wing: Stratos (Cyan/Violet)
 * - Right Wing: Solaris (Crimson/Emerald)
 * - Synergy Bridges between wings:
 *   - Meteor Drop (between Juggernaut Slam & Stratos Flight)
 *   - Searing Blink (between Stratos Teleport & Solaris Inferno)
 */
export const SKILL_TREE: SkillNode[] = [
  // ================= CENTRAL ORIGIN HUB =================
  {
    id: 'genesis_core',
    tier: 1,
    archetype: 'core',
    name: 'Genesis Spark',
    maxRank: 1,
    costPerRank: 0,
    requires: [],
    gameplaySummary:
      'Your nascent meta-human catalyst. Unlocks access to the Juggernaut, Stratos, and Solaris branches.',
    rankScaleSummary: 'Active by default — invest Skill Points into any neighboring archetype node.',
    appearanceSummary: 'Subtle energy core embedded in your chest emblem.',
    accentHex: '#f8fafc',
    x: 500,
    y: 330,
  },

  // ================= ARCHETYPE 1: JUGGERNAUT (LEFT) =================
  {
    id: 'jug_strength',
    tier: 1,
    archetype: 'juggernaut',
    name: 'Titan Strength',
    hotkey: 'LMB',
    maxRank: 5,
    costPerRank: 1,
    requires: [{ id: 'genesis_core', minRank: 1 }],
    gameplaySummary:
      'Amplifies melee punches, knockback, and structural demolition across city props.',
    rankScaleSummary: '+22% melee & prop smash damage per rank (up to +110% at Rank 5).',
    appearanceSummary: 'Evolves fists into reinforced metallic gauntlets with glowing power knuckles.',
    accentHex: '#f59e0b',
    x: 340,
    y: 270,
  },
  {
    id: 'jug_resilience',
    tier: 1,
    archetype: 'juggernaut',
    name: 'Dense Resilience',
    maxRank: 5,
    costPerRank: 1,
    requires: [{ id: 'genesis_core', minRank: 1 }],
    gameplaySummary:
      'Hardens cellular density to expand Max Vitality and shave off incoming Syndicate damage.',
    rankScaleSummary: '+35 Max HP & +6% armor damage reduction per rank (up to +175 HP, 30% armor).',
    appearanceSummary: 'Adds sculpted hex-collar armor and reinforced chestplate trim.',
    accentHex: '#f59e0b',
    x: 350,
    y: 410,
  },
  {
    id: 'jug_slam',
    tier: 2,
    archetype: 'juggernaut',
    name: 'Seismic Slam',
    hotkey: 'Q',
    maxRank: 3,
    costPerRank: 1,
    requires: [{ id: 'jug_strength', minRank: 2 }],
    gameplaySummary:
      'Unlocks [Q] Seismic Slam: shatters enemy shields, wrecks cover, and launches squads skyward.',
    rankScaleSummary: 'Radius 8.5m -> 11.5m -> 14.5m · Damage 68 -> 100 -> 135.',
    appearanceSummary: 'Mounts heavy beveled shoulder pauldrons and kinetic impact vents.',
    accentHex: '#f59e0b',
    x: 195,
    y: 235,
  },
  {
    id: 'jug_recovery',
    tier: 2,
    archetype: 'juggernaut',
    name: 'Hulk Recovery',
    maxRank: 3,
    costPerRank: 1,
    requires: [{ id: 'jug_resilience', minRank: 2 }],
    gameplaySummary:
      'Extreme cellular healing and tireless stamina—at Rank 3 dashes & strikes cost zero stamina.',
    rankScaleSummary: 'Passive heal +4 -> +8 -> +14 HP/s · Rank 3 grants relentless energy regen.',
    appearanceSummary: 'Expands torso into a broad, muscular exo-frame with glowing ribs.',
    accentHex: '#fbbf24',
    x: 205,
    y: 430,
  },
  {
    id: 'jug_colossus',
    tier: 4,
    archetype: 'juggernaut',
    name: 'Colossus Overdrive',
    maxRank: 1,
    costPerRank: 2,
    requires: [
      { id: 'jug_slam', minRank: 2 },
      { id: 'jug_recovery', minRank: 2 },
    ],
    gameplaySummary:
      'Capstone: Every 3rd melee finisher erupts in a 6m kinetic shockwave and doubles vehicle/pylon damage.',
    rankScaleSummary: 'Permanent Apex Kinetic mastery with heavy hit-stop finishers.',
    appearanceSummary: 'Full towering exo-titan frame with glowing twin shoulder reactor cores.',
    accentHex: '#fbbf24',
    x: 80,
    y: 330,
    isCapstone: true,
  },

  // ================= ARCHETYPE 2: STRATOS (TOP) =================
  {
    id: 'str_velocity',
    tier: 1,
    archetype: 'stratos',
    name: 'Hyper Velocity',
    hotkey: 'Shift',
    maxRank: 5,
    costPerRank: 1,
    requires: [{ id: 'genesis_core', minRank: 1 }],
    gameplaySummary:
      'Boosts sprint speed, jump reach, and unlocks [Shift] Sonic Dash with brief dodge invulnerability.',
    rankScaleSummary: '+11% sprint speed & longer dash burst per rank.',
    appearanceSummary: 'Equips sleek aerodynamic ankle thrusters and calf fins.',
    accentHex: '#06b6d4',
    x: 425,
    y: 190,
  },
  {
    id: 'str_capacitor',
    tier: 1,
    archetype: 'stratos',
    name: 'Meta Capacitor',
    maxRank: 5,
    costPerRank: 1,
    requires: [{ id: 'genesis_core', minRank: 1 }],
    gameplaySummary:
      'Expands Meta Energy capacity and accelerates ability recharge across all powers.',
    rankScaleSummary: '+22 Max Energy & +16% faster Energy recovery per rank.',
    appearanceSummary: 'Activates luminous bio-electric conduits along arms and torso.',
    accentHex: '#38bdf8',
    x: 575,
    y: 190,
  },
  {
    id: 'str_flight',
    tier: 3,
    archetype: 'stratos',
    name: 'Skybound Flight',
    hotkey: 'F',
    maxRank: 3,
    costPerRank: 1,
    requires: [{ id: 'str_velocity', minRank: 2 }],
    gameplaySummary:
      'Rank 1: Double-jump & hover. Rank 2: Full Free Flight [F]. Rank 3: Supersonic cruise above skyscrapers.',
    rankScaleSummary: 'Flight speed 19 -> 25 -> 34 m/s · Rank 3 cuts flight energy drain in half.',
    appearanceSummary: 'Mounts dual-nozzle jetpack (R1) then deploys swept metallic aero-wings (R2+).',
    accentHex: '#06b6d4',
    x: 390,
    y: 78,
  },
  {
    id: 'str_teleport',
    tier: 2,
    archetype: 'stratos',
    name: 'Phase Teleport',
    hotkey: 'C',
    maxRank: 3,
    costPerRank: 1,
    requires: [{ id: 'str_capacitor', minRank: 1 }],
    gameplaySummary:
      'Unlocks [C] instant spatial blink forward—phase right behind Shield Enforcers or out of boss telegraphs.',
    rankScaleSummary: 'Blink distance 15m -> 24m -> 35m · Cooldown 3.0s -> 2.1s -> 1.3s.',
    appearanceSummary: 'Manifests floating phase-shift emitter blades behind your shoulders.',
    accentHex: '#818cf8',
    x: 610,
    y: 78,
  },
  {
    id: 'str_quantum',
    tier: 4,
    archetype: 'stratos',
    name: 'Quantum Aftershock',
    maxRank: 1,
    costPerRank: 2,
    requires: [
      { id: 'str_flight', minRank: 2 },
      { id: 'str_teleport', minRank: 2 },
    ],
    gameplaySummary:
      'Capstone: Phase Teleport resets Sonic Dash cooldown and unleashes a staggering temporal shockwave.',
    rankScaleSummary: 'Instant chain mobility: Teleport -> Dash -> Airborne Strike with zero downtime.',
    appearanceSummary: 'Projects twin kinetic contrail emitters and glowing optical visor bands.',
    accentHex: '#38bdf8',
    x: 500,
    y: 34,
    isCapstone: true,
  },

  // ================= ARCHETYPE 3: SOLARIS (RIGHT) =================
  {
    id: 'sol_conduit',
    tier: 1,
    archetype: 'solaris',
    name: 'Primal Conduit',
    maxRank: 3,
    costPerRank: 1,
    requires: [{ id: 'genesis_core', minRank: 1 }],
    gameplaySummary:
      'Awakens elemental thermal & biotic energy inside your cells, boosting all elemental & heal output.',
    rankScaleSummary: '+18% Solar Flare, Fire Burn & Primal Mending power per rank.',
    appearanceSummary: 'Ignites luminous meta-human eyes and radiant chest reactor core.',
    accentHex: '#ef4444',
    x: 655,
    y: 330,
  },
  {
    id: 'sol_flare',
    tier: 2,
    archetype: 'solaris',
    name: 'Solar Flare',
    hotkey: 'E',
    maxRank: 3,
    costPerRank: 1,
    requires: [{ id: 'sol_conduit', minRank: 1 }],
    gameplaySummary:
      'Unlocks [E] / RMB aimed solar blast. Upgrades from focused bolt to 3-bolt fan to explosive Hypernova.',
    rankScaleSummary: 'R1: Focused Bolt · R2: Triple Fan Volley · R3: Explosive Hypernova Detonation.',
    appearanceSummary: 'Spawns floating thermal emitter orbs hovering behind your shoulders.',
    accentHex: '#ef4444',
    x: 795,
    y: 235,
  },
  {
    id: 'sol_inferno',
    tier: 3,
    archetype: 'solaris',
    name: 'Primal Inferno',
    maxRank: 3,
    costPerRank: 1,
    requires: [{ id: 'sol_flare', minRank: 1 }],
    gameplaySummary:
      'Infuses melee punches, Slams & Flares with Primal Fire that ignites enemies for burning damage over time.',
    rankScaleSummary: 'Ignites enemies for 14 -> 24 -> 38 Burn DMG/sec for 4 seconds.',
    appearanceSummary: 'Projects blazing orange-gold fire embers on gauntlets and dorsal energy wings.',
    accentHex: '#f97316',
    x: 915,
    y: 280,
  },
  {
    id: 'sol_mending',
    tier: 2,
    archetype: 'solaris',
    name: 'Primal Mending',
    hotkey: 'R',
    maxRank: 3,
    costPerRank: 1,
    requires: [{ id: 'sol_conduit', minRank: 1 }],
    gameplaySummary:
      'Unlocks [R] Biotic Restoration wave that heals YOU, heals nearby citizens/NPCs, and deletes incoming fire.',
    rankScaleSummary: 'Restores +45 -> +85 -> +135 Vitality & repels nearby Syndicate squads.',
    appearanceSummary: 'Spawns orbiting crystalline emerald-gold defense shards around your torso.',
    accentHex: '#10b981',
    x: 795,
    y: 430,
  },
  {
    id: 'sol_phoenix',
    tier: 4,
    archetype: 'solaris',
    name: 'Phoenix Lattice',
    maxRank: 1,
    costPerRank: 2,
    requires: [
      { id: 'sol_inferno', minRank: 2 },
      { id: 'sol_mending', minRank: 2 },
    ],
    gameplaySummary:
      'Capstone: Once per fight, lethal damage triggers an explosive Phoenix rebirth restoring 65% HP and burning nearby foes.',
    rankScaleSummary: 'Auto-revive solar burst + radiant dorsal fire wings & crown halo.',
    appearanceSummary: 'Full sovereign energy wings paired with a rotating radiant crown halo.',
    accentHex: '#fbbf24',
    x: 915,
    y: 395,
    isCapstone: true,
  },

  // ================= CROSS-ARCHETYPE SYNERGY BRIDGES =================
  {
    id: 'syn_meteor_drop',
    tier: 3,
    archetype: 'synergy',
    name: 'Meteor Drop',
    maxRank: 1,
    costPerRank: 2,
    requires: [
      { id: 'jug_slam', minRank: 1 },
      { id: 'str_flight', minRank: 1 },
    ],
    gameplaySummary:
      'Synergy (Juggernaut + Stratos): Triggering Seismic Slam [Q] while airborne or flying dives like a meteor for +65% radius & damage.',
    rankScaleSummary: 'Massive vertical dive-bomb shockwave that instantly cracks boss shields.',
    appearanceSummary: 'Adds gold-cyan kinetic thruster trim to pauldrons and boots.',
    accentHex: '#a855f7',
    x: 270,
    y: 125,
    isSynergy: true,
  },
  {
    id: 'syn_searing_blink',
    tier: 3,
    archetype: 'synergy',
    name: 'Searing Blink',
    maxRank: 1,
    costPerRank: 2,
    requires: [
      { id: 'str_teleport', minRank: 1 },
      { id: 'sol_flare', minRank: 1 },
    ],
    gameplaySummary:
      'Synergy (Stratos + Solaris): Phase Teleport [C] detonates a blazing 7m solar ring on arrival, dealing 65 damage & igniting all targets.',
    rankScaleSummary: 'Turns defensive teleporting into an explosive elemental ambush opener.',
    appearanceSummary: 'Adds crackling violet-solar energy arcs around shoulder emitters.',
    accentHex: '#a855f7',
    x: 730,
    y: 125,
    isSynergy: true,
  },
];
