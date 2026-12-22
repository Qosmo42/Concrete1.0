import * as THREE from 'three';
import { COSMETIC_CATALOG } from '../data/cosmetics';
import { EquippedCosmetics, HeroProfile, SkillId, SkillRanks } from '../types/game';

export interface HeroRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  capePivot: THREE.Group | null;
  wingsGroup: THREE.Group | null;
  fireWingsGroup: THREE.Group | null;
  orbsGroup: THREE.Group | null;
  crownGroup: THREE.Group | null;
  haloMesh: THREE.Mesh | null;
  shieldShardsGroup: THREE.Group | null;
  phaseBladesGroup: THREE.Group | null;
  thrusterFlames: THREE.Mesh[];
  auraColor: THREE.Color;
}

const DEFAULT_HERO_PROFILE: HeroProfile = {
  name: 'Nova',
  origin: 'street',
  build: 'athletic',
  skinTone: '#e6b89c',
  hairColor: '#1e293b',
  starterAccent: '#38bdf8',
};

function findCosmetic(id: string) {
  return COSMETIC_CATALOG.find((item) => item.id === id) ?? COSMETIC_CATALOG[0];
}

function getRank(ranks: SkillRanks, id: SkillId): number {
  return ranks[id] ?? 0;
}

function createExtrudedChestGeo(topHalfW: number, waistHalfW: number, height: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-waistHalfW, 0);
  shape.lineTo(waistHalfW, 0);
  shape.lineTo(topHalfW, height * 0.72);
  shape.lineTo(topHalfW * 0.72, height);
  shape.lineTo(-topHalfW * 0.72, height);
  shape.lineTo(-topHalfW, height * 0.72);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

export function buildHeroRig(
  skillRanks: SkillRanks,
  cosmetics: EquippedCosmetics,
  heroProfile: HeroProfile = DEFAULT_HERO_PROFILE,
): HeroRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const suit = findCosmetic(cosmetics.suit);
  const head = findCosmetic(cosmetics.headgear);
  const back = findCosmetic(cosmetics.backgear);
  const aura = findCosmetic(cosmetics.aura);

  // Read archetype & synergy ranks
  const strRank = getRank(skillRanks, 'jug_strength');
  const resRank = getRank(skillRanks, 'jug_resilience');
  const slamRank = getRank(skillRanks, 'jug_slam');
  const recRank = getRank(skillRanks, 'jug_recovery');
  const colossusRank = getRank(skillRanks, 'jug_colossus');

  const velRank = getRank(skillRanks, 'str_velocity');
  const capRank = getRank(skillRanks, 'str_capacitor');
  const flightRank = getRank(skillRanks, 'str_flight');
  const tpRank = getRank(skillRanks, 'str_teleport');
  const quantumRank = getRank(skillRanks, 'str_quantum');

  const conduitRank = getRank(skillRanks, 'sol_conduit');
  const flareRank = getRank(skillRanks, 'sol_flare');
  const infernoRank = getRank(skillRanks, 'sol_inferno');
  const mendRank = getRank(skillRanks, 'sol_mending');
  const phoenixRank = getRank(skillRanks, 'sol_phoenix');

  const meteorDropRank = getRank(skillRanks, 'syn_meteor_drop');
  const searingBlinkRank = getRank(skillRanks, 'syn_searing_blink');

  const effectiveAuraHex =
    cosmetics.aura === 'aura_cyan' && heroProfile.starterAccent
      ? heroProfile.starterAccent
      : aura.primaryColor;
  // Before the Genesis accident the hero is a regular courier: no glow
  const powered = getRank(skillRanks, 'genesis_core') > 0;
  const auraColor = new THREE.Color(powered ? effectiveAuraHex : '#475569');
  const fireColor = new THREE.Color('#f97316');
  const healColor = new THREE.Color('#10b981');
  const synergyColor = new THREE.Color('#a855f7');

  const buildWidthMul =
    heroProfile.build === 'heavy' ? 1.15 : heroProfile.build === 'slim' ? 0.91 : 1.0;
  const buildHeightMul =
    heroProfile.build === 'heavy' ? 1.04 : heroProfile.build === 'slim' ? 0.99 : 1.0;

  // Juggernaut Hulk-frame evolution
  const torsoWidthScale =
    buildWidthMul * (1 + strRank * 0.032 + recRank * 0.055 + colossusRank * 0.14);
  const heightScale = buildHeightMul * (1 + recRank * 0.025 + colossusRank * 0.08);
  const isArmoredSuit = suit.variant !== 'rookie';
  const hasConduits = capRank > 0 || conduitRank > 0 || isArmoredSuit;
  const hasGauntlets = strRank > 0 || slamRank > 0;
  const hasShoulderArmor = resRank >= 2 || slamRank > 0 || colossusRank > 0;

  const primaryMat = new THREE.MeshStandardMaterial({
    color: suit.primaryColor,
    roughness: isArmoredSuit ? 0.32 : 0.68,
    metalness: isArmoredSuit ? 0.48 : 0.1,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: suit.secondaryColor,
    roughness: 0.45,
    metalness: 0.34,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: suit.accentColor,
    roughness: 0.25,
    metalness: 0.65,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: heroProfile.skinTone || '#e6b89c',
    roughness: 0.62,
    metalness: 0.04,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: heroProfile.hairColor || '#1e293b',
    roughness: 0.72,
    metalness: 0.08,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: auraColor,
    emissive: auraColor,
    emissiveIntensity: powered ? 1.55 + Math.min(1.1, (capRank + conduitRank) * 0.2) : 0,
    roughness: 0.18,
    metalness: 0.22,
  });
  const fireGlowMat = new THREE.MeshStandardMaterial({
    color: fireColor,
    emissive: fireColor,
    emissiveIntensity: 2.1,
    roughness: 0.18,
    metalness: 0.15,
  });
  const healGlowMat = new THREE.MeshStandardMaterial({
    color: healColor,
    emissive: healColor,
    emissiveIntensity: 1.85,
    roughness: 0.18,
    metalness: 0.2,
  });

  // Ground contact shadow plane
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 18),
    new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);

  // ================= SCULPTED V-TAPER TORSO =================
  const chestW = 0.33 * torsoWidthScale;
  const waistW = 0.21 * torsoWidthScale;
  const chestGeo = createExtrudedChestGeo(chestW, waistW, 0.74, 0.26);
  const torso = new THREE.Mesh(chestGeo, primaryMat);
  torso.position.set(0, 0.94, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // Pelvis & sculpted utility belt
  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(waistW * 0.96, waistW * 0.86, 0.22, 8),
    secondaryMat,
  );
  pelvis.position.set(0, 0.85, 0);
  pelvis.castShadow = true;
  bodyGroup.add(pelvis);

  const belt = new THREE.Mesh(
    new THREE.BoxGeometry(waistW * 2.14, 0.1, 0.33),
    trimMat,
  );
  belt.position.set(0, 0.96, 0);
  bodyGroup.add(belt);

  const buckle = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.075, 0),
    hasConduits ? glowMat : trimMat,
  );
  buckle.position.set(0, 0.96, 0.175);
  buckle.scale.set(1.2, 0.9, 0.55);
  bodyGroup.add(buckle);

  // Sculpted pectoral V-chevron & collar
  const chestChevron = new THREE.Mesh(
    new THREE.BoxGeometry(chestW * 1.48, 0.1, 0.34),
    secondaryMat,
  );
  chestChevron.position.set(0, 1.48, 0.02);
  bodyGroup.add(chestChevron);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.22, 0.1, 8),
    resRank > 0 ? trimMat : secondaryMat,
  );
  collar.position.set(0, 1.7, 0);
  bodyGroup.add(collar);

  // Genesis Core chest emblem (grows more radiant with Solaris / Capacitor)
  const coreRadius = 0.085 + conduitRank * 0.015 + colossusRank * 0.03;
  const coreRing = new THREE.Mesh(
    new THREE.TorusGeometry(coreRadius, 0.018, 6, 12),
    trimMat,
  );
  coreRing.position.set(0, 1.38, 0.175);
  bodyGroup.add(coreRing);

  const coreGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(coreRadius * 0.72, 0),
    infernoRank > 0 ? fireGlowMat : glowMat,
  );
  coreGem.position.set(0, 1.38, 0.185);
  coreGem.scale.set(1, 1.2, 0.55);
  bodyGroup.add(coreGem);

  // Ribbed Hulk recovery plates & bio-conduit lines
  if (recRank > 0 || capRank > 0) {
    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 0.34, 0.35),
        recRank >= 2 ? glowMat : trimMat,
      );
      rib.position.set(side * (waistW * 0.78), 1.24, 0.01);
      rib.rotation.z = side * -0.18;
      bodyGroup.add(rib);
    }
  }

  // Colossus twin shoulder reactor vents
  if (colossusRank > 0) {
    for (const side of [-1, 1]) {
      const stack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, 0.24, 7),
        secondaryMat,
      );
      stack.position.set(side * (chestW + 0.08), 1.66, -0.08);
      stack.rotation.z = side * -0.25;
      bodyGroup.add(stack);

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.072, 8, 6),
        fireGlowMat,
      );
      core.position.set(side * (chestW + 0.11), 1.78, -0.08);
      bodyGroup.add(core);
    }
  }

  // ================= SCULPTED HEAD & COSMETIC HEADGEAR =================
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.88, 0);
  bodyGroup.add(headGroup);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.1, 0.14, 8),
    skinMat,
  );
  neck.position.y = -0.14;
  headGroup.add(neck);

  const isFullHelm = head.variant === 'helm';
  // Sculpted angular superhero head (cranium + jawline)
  const cranium = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.185, 1),
    isFullHelm ? primaryMat : skinMat,
  );
  cranium.scale.set(0.95, 1.06, 0.98);
  cranium.castShadow = true;
  headGroup.add(cranium);

  if (!isFullHelm) {
    // Styled sculpted low-poly hair
    const hairTop = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.195, 0),
      hairMat,
    );
    hairTop.position.set(0, 0.075, -0.02);
    hairTop.scale.set(1.02, 0.72, 1.04);
    headGroup.add(hairTop);

    const hairSweep = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.22, 6),
      hairMat,
    );
    hairSweep.position.set(0.05, 0.15, 0.08);
    hairSweep.rotation.set(0.55, 0, -0.45);
    headGroup.add(hairSweep);
  }

  // Luminous meta-human eyes (ignite when Solaris Conduit or Quantum/Armor active)
  const eyeMat =
    conduitRank > 0 || phoenixRank > 0
      ? infernoRank > 0
        ? fireGlowMat
        : glowMat
      : new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2 });

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.024, 0.022), eyeMat);
    eye.position.set(side * 0.068, 0.02, 0.172);
    headGroup.add(eye);
  }

  // Headgear cosmetics
  if (head.variant === 'domino') {
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.08), secondaryMat);
    mask.position.set(0, 0.02, 0.14);
    headGroup.add(mask);
  } else if (head.variant === 'visor' || quantumRank > 0) {
    const visorBand = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.085, 0.13), secondaryMat);
    visorBand.position.set(0, 0.02, 0.115);
    headGroup.add(visorBand);
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.036, 0.04), glowMat);
    optic.position.set(0, 0.02, 0.178);
    headGroup.add(optic);
  } else if (head.variant === 'helm') {
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.34), trimMat);
    crest.position.set(0, 0.17, -0.01);
    headGroup.add(crest);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.075, 0.06), glowMat);
    visor.position.set(0, 0.02, 0.165);
    headGroup.add(visor);
  } else if (head.variant === 'crest') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.024, 6, 12), trimMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.07;
    headGroup.add(band);
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.25, 4), trimMat);
      fin.position.set(side * 0.21, 0.15, -0.02);
      fin.rotation.z = side * -0.58;
      fin.rotation.x = -0.25;
      headGroup.add(fin);
    }
  }

  // Phoenix Lattice radiant crown halo
  let crownGroup: THREE.Group | null = null;
  if (phoenixRank > 0) {
    crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.28, 0);
    const haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.02, 8, 20),
      fireGlowMat,
    );
    haloRing.rotation.x = Math.PI / 2;
    crownGroup.add(haloRing);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), fireGlowMat);
      spike.position.set(Math.cos(a) * 0.24, 0.02, Math.sin(a) * 0.24);
      crownGroup.add(spike);
    }
    headGroup.add(crownGroup);
  }

  // ================= SCULPTED ARMS & GAUNTLETS =================
  const shoulderX = chestW + 0.11;
  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * shoulderX, 1.56, 0);

    // Shoulder deltoid / beveled pauldron
    const shoulderGeo = hasShoulderArmor
      ? new THREE.OctahedronGeometry(0.165 + slamRank * 0.015 + colossusRank * 0.04, 0)
      : new THREE.SphereGeometry(0.12, 8, 6);
    const pauldron = new THREE.Mesh(
      shoulderGeo,
      hasShoulderArmor ? secondaryMat : primaryMat,
    );
    pauldron.scale.set(1.08, 0.9, 1.05);
    pauldron.castShadow = true;
    armPivot.add(pauldron);

    if (meteorDropRank > 0) {
      const synTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.145, 0.02, 6, 10),
        new THREE.MeshStandardMaterial({
          color: synergyColor,
          emissive: synergyColor,
          emissiveIntensity: 1.8,
        }),
      );
      synTrim.rotation.y = Math.PI / 2;
      armPivot.add(synTrim);
    }

    // Upper arm bicep
    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.075, 0.34, 7),
      primaryMat,
    );
    upperArm.position.y = -0.22;
    upperArm.castShadow = true;
    armPivot.add(upperArm);

    // Forearm & Strength gauntlets
    const gauntletSize = 1 + strRank * 0.085 + colossusRank * 0.16;
    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.078 * gauntletSize,
        0.092 * gauntletSize,
        0.34,
        7,
      ),
      hasGauntlets ? secondaryMat : primaryMat,
    );
    forearm.position.y = -0.53;
    forearm.castShadow = true;
    armPivot.add(forearm);

    // Fist / Power knuckle
    const fist = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.095 * gauntletSize, 0),
      hasGauntlets ? trimMat : skinMat,
    );
    fist.position.y = -0.73;
    armPivot.add(fist);

    if (hasGauntlets || infernoRank > 0) {
      const knuckleBand = new THREE.Mesh(
        new THREE.BoxGeometry(0.15 * gauntletSize, 0.085, 0.17 * gauntletSize),
        infernoRank > 0 ? fireGlowMat : glowMat,
      );
      knuckleBand.position.set(0, -0.68, 0.02);
      armPivot.add(knuckleBand);
    }

    return armPivot;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  bodyGroup.add(leftArm, rightArm);

  // ================= SCULPTED LEGS & ANKLE THRUSTERS =================
  const thrusterFlames: THREE.Mesh[] = [];
  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * (waistW * 0.58), 0.78, 0);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.085, 0.4, 7),
      secondaryMat,
    );
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    legPivot.add(thigh);

    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.074, 0.38, 7),
      primaryMat,
    );
    shin.position.y = -0.56;
    shin.castShadow = true;
    legPivot.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.28), secondaryMat);
    boot.position.set(0, -0.72, 0.05);
    boot.castShadow = true;
    legPivot.add(boot);

    // Hyper Velocity ankle fins & thrusters
    if (velRank > 0 || flightRank > 0) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 4), trimMat);
      fin.position.set(side * 0.095, -0.55, -0.05);
      fin.rotation.x = -0.55;
      fin.rotation.z = side * -0.22;
      legPivot.add(fin);

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.055, 0.34, 6),
        infernoRank > 0 ? fireGlowMat : glowMat,
      );
      flame.position.set(0, -0.92, -0.03);
      flame.rotation.x = Math.PI;
      flame.visible = false;
      legPivot.add(flame);
      thrusterFlames.push(flame);
    }

    return legPivot;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  bodyGroup.add(leftLeg, rightLeg);

  // ================= COSMETIC BACKGEAR (CAPE / SCARF / HOLO-MANTLE) =================
  let capePivot: THREE.Group | null = null;
  if (back.variant !== 'none') {
    capePivot = new THREE.Group();
    capePivot.position.set(0, 1.62, -0.17);
    if (back.variant === 'scarf') {
      const tail1 = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.72, 0.04),
        new THREE.MeshStandardMaterial({ color: back.primaryColor, roughness: 0.6 }),
      );
      tail1.position.set(0.08, -0.35, -0.06);
      tail1.rotation.x = 0.2;
      capePivot.add(tail1);
    } else if (back.variant === 'cape') {
      const capeMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 1.18, 0.035),
        new THREE.MeshStandardMaterial({
          color: back.primaryColor,
          roughness: 0.55,
          side: THREE.DoubleSide,
        }),
      );
      capeMesh.position.set(0, -0.56, -0.07);
      capeMesh.rotation.x = 0.14;
      capeMesh.castShadow = true;
      capePivot.add(capeMesh);
    } else if (back.variant === 'holo') {
      const holoMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.78, 1.12, 0.02),
        new THREE.MeshStandardMaterial({
          color: back.primaryColor,
          emissive: back.primaryColor,
          emissiveIntensity: 1.35,
          transparent: true,
          opacity: 0.56,
        }),
      );
      holoMesh.position.set(0, -0.54, -0.08);
      holoMesh.rotation.x = 0.18;
      capePivot.add(holoMesh);
    }
    bodyGroup.add(capePivot);
  }

  // ================= STRATOS JETPACK & SWEPT AERO-WINGS =================
  let wingsGroup: THREE.Group | null = null;
  if (flightRank > 0) {
    wingsGroup = new THREE.Group();
    wingsGroup.position.set(0, 1.45, -0.2);

    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.16), secondaryMat);
    wingsGroup.add(pack);

    for (const side of [-1, 1]) {
      const nozzle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.062, 0.22, 7),
        trimMat,
      );
      nozzle.position.set(side * 0.1, -0.18, -0.04);
      wingsGroup.add(nozzle);

      const jetFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.052, 0.44, 6),
        glowMat,
      );
      jetFlame.position.set(side * 0.1, -0.45, -0.04);
      jetFlame.rotation.x = Math.PI;
      jetFlame.visible = false;
      wingsGroup.add(jetFlame);
      thrusterFlames.push(jetFlame);

      if (flightRank >= 2) {
        const wingSpan = flightRank >= 3 ? 1.18 : 0.84;
        const wingBlade = new THREE.Mesh(
          new THREE.BoxGeometry(wingSpan, 0.13, 0.04),
          trimMat,
        );
        wingBlade.position.set(side * (wingSpan * 0.5 + 0.12), 0.1, -0.04);
        wingBlade.rotation.z = side * 0.24;
        wingBlade.rotation.y = side * -0.18;
        wingsGroup.add(wingBlade);

        const energyEdge = new THREE.Mesh(
          new THREE.BoxGeometry(wingSpan * 0.96, 0.06, 0.025),
          glowMat,
        );
        energyEdge.position.set(side * (wingSpan * 0.5 + 0.12), 0.0, -0.05);
        energyEdge.rotation.z = side * 0.24;
        energyEdge.rotation.y = side * -0.18;
        wingsGroup.add(energyEdge);
      }
    }
    bodyGroup.add(wingsGroup);
  }

  // ================= STRATOS PHASE TELEPORT BLADES =================
  let phaseBladesGroup: THREE.Group | null = null;
  if (tpRank > 0) {
    phaseBladesGroup = new THREE.Group();
    phaseBladesGroup.position.set(0, 1.54, -0.26);
    const bladeMat =
      searingBlinkRank > 0
        ? new THREE.MeshStandardMaterial({
            color: synergyColor,
            emissive: synergyColor,
            emissiveIntensity: 2.0,
          })
        : new THREE.MeshStandardMaterial({
            color: '#818cf8',
            emissive: '#818cf8',
            emissiveIntensity: 1.9,
          });
    for (const side of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), bladeMat);
      blade.scale.set(0.45, 2.3 + tpRank * 0.25, 0.3);
      blade.position.set(side * 0.44, 0.16, -0.06);
      blade.rotation.z = side * -0.45;
      phaseBladesGroup.add(blade);
    }
    bodyGroup.add(phaseBladesGroup);
  }

  // ================= SOLARIS THERMAL ORBS & DORSAL FIRE WINGS =================
  let orbsGroup: THREE.Group | null = null;
  if (flareRank > 0) {
    orbsGroup = new THREE.Group();
    orbsGroup.position.set(0, 1.48, 0);
    const orbCount = Math.min(3, flareRank);
    for (let i = 0; i < orbCount; i++) {
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.105, 1),
        infernoRank > 0 ? fireGlowMat : glowMat,
      );
      const a = (i / orbCount) * Math.PI * 2;
      orb.position.set(Math.cos(a) * 0.72, 0.14, Math.sin(a) * 0.72);
      orbsGroup.add(orb);
    }
    bodyGroup.add(orbsGroup);
  }

  let fireWingsGroup: THREE.Group | null = null;
  if (infernoRank >= 2 || phoenixRank > 0) {
    fireWingsGroup = new THREE.Group();
    fireWingsGroup.position.set(0, 1.42, -0.25);
    const featherCount = phoenixRank > 0 ? 4 : 3;
    for (const side of [-1, 1]) {
      for (let f = 0; f < featherCount; f++) {
        const plume = new THREE.Mesh(
          new THREE.ConeGeometry(0.08, 0.65 + f * 0.16, 4),
          fireGlowMat,
        );
        plume.position.set(
          side * (0.36 + f * 0.22),
          0.22 - f * 0.11,
          -0.06 - f * 0.03,
        );
        plume.rotation.z = side * (-0.75 - f * 0.22);
        plume.rotation.x = -0.2;
        fireWingsGroup.add(plume);
      }
    }
    bodyGroup.add(fireWingsGroup);
  }

  // ================= SOLARIS PRIMAL MENDING CRYSTALS =================
  let shieldShardsGroup: THREE.Group | null = null;
  if (mendRank > 0) {
    shieldShardsGroup = new THREE.Group();
    shieldShardsGroup.position.set(0, 1.18, 0);
    const count = 2 + mendRank;
    for (let i = 0; i < count; i++) {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), healGlowMat);
      shard.scale.set(0.65, 1.65, 0.65);
      const angle = (i / count) * Math.PI * 2;
      shard.position.set(Math.cos(angle) * 0.76, 0, Math.sin(angle) * 0.76);
      shieldShardsGroup.add(shard);
    }
    bodyGroup.add(shieldShardsGroup);
  }

  // Back halo ring when at least 1 capstone or synergy is unlocked
  let haloMesh: THREE.Mesh | null = null;
  if (colossusRank > 0 || quantumRank > 0 || phoenixRank > 0 || meteorDropRank > 0 || searingBlinkRank > 0) {
    haloMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.025, 8, 22),
      phoenixRank > 0 ? fireGlowMat : glowMat,
    );
    haloMesh.position.set(0, 1.56, -0.32);
    bodyGroup.add(haloMesh);
  }

  bodyGroup.scale.set(1, heightScale, 1);

  return {
    root,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    capePivot,
    wingsGroup,
    fireWingsGroup,
    orbsGroup,
    crownGroup,
    haloMesh,
    shieldShardsGroup,
    phaseBladesGroup,
    thrusterFlames,
    auraColor,
  };
}
