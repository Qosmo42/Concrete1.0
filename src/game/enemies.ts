import * as THREE from 'three';
import { EnemyKind } from '../types/game';
import type { EnemyModelState } from './enemyModels';

export type BossTelegraphKind = 'slam' | 'beam' | 'barrage' | null;

export interface EnemyEntity {
  id: number;
  /** Enemy level (scales HP, damage and XP) */
  level: number;
  /** Set when spawned by a street crime */
  crimeId?: number;
  /** AI stays idle while the hero is farther than this */
  idleBeyond?: number;
  /** runs away toward this point and never attacks (the prologue's bag thief) */
  fleeTo?: { x: number; z: number };
  kind: EnemyKind;
  name: string;
  bossTitle?: string;
  isBoss: boolean;
  mesh: THREE.Group;
  hpBarFill: THREE.Mesh;
  hpBarBg: THREE.Mesh;
  hp: number;
  maxHp: number;
  speed: number;
  attackRange: number;
  attackCooldown: number;
  attackTimer: number;
  damage: number;
  rewardMoney: number;
  rewardXp: number;
  radius: number;
  height: number;
  hitFlashTimer: number;
  staggerTimer: number;
  // Burn DoT state
  burnTimer: number;
  burnDps: number;
  burnTickAccum: number;
  burnMesh: THREE.Mesh | null;
  // Enforcer frontal shield
  frontalShieldHp: number;
  frontalShieldMax: number;
  frontalShieldMesh: THREE.Mesh | null;
  // Sniper / Boss laser sight telegraph
  laserMesh: THREE.Mesh | null;
  sniperAimTimer: number;
  // Multi-phase Boss mechanics
  phase: number;
  maxPhases: number;
  shieldActive: boolean;
  bossDomeMesh: THREE.Mesh | null;
  telegraphKind: BossTelegraphKind;
  telegraphTimer: number;
  telegraphMax: number;
  telegraphRadius: number;
  telegraphTarget: THREE.Vector3;
  telegraphRingMesh: THREE.Mesh | null;
  telegraphLabel: string | null;
  // Sub-parts for animation
  rotorMesh?: THREE.Object3D;
  weaponArm?: THREE.Object3D;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  wingsMesh?: THREE.Object3D;
  // Movement
  velocity: THREE.Vector3;
  homePos: THREE.Vector3;
  strafeSign: number;
  alive: boolean;
  /** Power-system statuses */
  st: EnemyStatus;
  /** Astra's animated model, when loaded (the procedural body is hidden) */
  model?: EnemyModelState;
  /** parts that must stay visible when the model replaces the body */
  keepParts?: THREE.Object3D[];
}

export interface EnemyStatus {
  chill: number;
  frozen: number;
  wet: number;
  lift: number;
  fear: number;
  confuse: number;
  turned: number;
  turnedMul: number;
  exposed: number;
  banish: number;
  weaken: number;
  /** Diminishing returns for hard control */
  ccResist: number;
  wanderAngle: number;
  zoneHit: number;
  iceMesh: THREE.Mesh | null;
  statusSprite: THREE.Sprite | null;
  statusKey: string;
}

export function newEnemyStatus(): EnemyStatus {
  return {
    chill: 0,
    frozen: 0,
    wet: 0,
    lift: 0,
    fear: 0,
    confuse: 0,
    turned: 0,
    turnedMul: 1,
    exposed: 0,
    banish: 0,
    weaken: 0,
    ccResist: 0,
    wanderAngle: 0,
    zoneHit: 0,
    iceMesh: null,
    statusSprite: null,
    statusKey: '',
  };
}

let nextEnemyId = 1;

export function createEnemyEntity(kind: EnemyKind, x: number, z: number): EnemyEntity {
  const root = new THREE.Group();
  const isBoss = kind === 'boss_sledge' || kind === 'boss_krell' || kind === 'boss_voss';
  root.position.set(x, kind === 'drone' ? 3.8 : kind === 'boss_voss' ? 1.2 : 0, z);

  const darkArmor = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.42,
    metalness: 0.55,
  });
  const slateArmor = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.48,
    metalness: 0.45,
  });
  const crimsonAccent = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    roughness: 0.35,
    metalness: 0.38,
  });
  const hazardGold = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    roughness: 0.3,
    metalness: 0.5,
  });
  const redGlow = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#ef4444',
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });
  const cyanGlow = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#38bdf8',
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });
  const orangeGlow = new THREE.MeshStandardMaterial({
    color: '#f97316',
    emissive: '#f97316',
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });

  let name = 'Scout Drone';
  let bossTitle: string | undefined;
  let maxHp = 75;
  let speed = 8.4;
  let attackRange = 20;
  let attackCooldown = 1.65;
  let damage = 9;
  let rewardMoney = 28;
  let rewardXp = 32;
  let radius = 0.95;
  let height = 2.0;
  let maxPhases = 1;
  let frontalShieldMax = 0;

  let rotorMesh: THREE.Object3D | undefined;
  let weaponArm: THREE.Object3D | undefined;
  let leftLeg: THREE.Object3D | undefined;
  let rightLeg: THREE.Object3D | undefined;
  let wingsMesh: THREE.Object3D | undefined;
  let frontalShieldMesh: THREE.Mesh | null = null;
  let bossDomeMesh: THREE.Mesh | null = null;
  let laserMesh: THREE.Mesh | null = null;

  // Ground contact shadow
  if (kind !== 'drone') {
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(isBoss ? 1.55 : kind === 'mech' ? 1.3 : 0.65, 16),
      new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.03;
    root.add(shadowDisc);
  }

  if (kind === 'drone') {
    name = 'Scout Drone';
    maxHp = 72;
    speed = 8.6;
    attackRange = 22;
    attackCooldown = 1.75;
    damage = 8;
    rewardMoney = 26;
    rewardXp = 30;
    radius = 0.95;
    height = 1.5;

    const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), darkArmor);
    hull.scale.set(1.25, 0.7, 1.25);
    hull.castShadow = true;
    root.add(hull);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), redGlow);
    eye.position.set(0, -0.04, 0.56);
    root.add(eye);

    const rotorGroup = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 6, 16), crimsonAccent);
    ring.rotation.x = Math.PI / 2;
    rotorGroup.add(ring);
    for (const side of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.14), slateArmor);
      blade.position.set(side * 0.72, 0.32, 0);
      rotorGroup.add(blade);
    }
    root.add(rotorGroup);
    rotorMesh = rotorGroup;
  } else if (kind === 'brawler') {
    name = 'Vektor Brawler';
    maxHp = 105;
    speed = 8.2;
    attackRange = 3.1;
    attackCooldown = 1.15;
    damage = 13;
    rewardMoney = 36;
    rewardXp = 44;
    radius = 0.85;
    height = 2.05;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.84, 0.42), crimsonAccent);
    torso.position.y = 1.28;
    torso.castShadow = true;
    root.add(torso);

    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.42, 0.46), darkArmor);
    vest.position.y = 1.44;
    root.add(vest);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), darkArmor);
    head.position.y = 1.92;
    root.add(head);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.06), orangeGlow);
    visor.position.set(0, 1.93, 0.19);
    root.add(visor);

    const lLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.84, 7), darkArmor);
    lLeg.position.set(-0.2, 0.44, 0);
    const rLeg = lLeg.clone();
    rLeg.position.x = 0.2;
    root.add(lLeg, rLeg);
    leftLeg = lLeg;
    rightLeg = rLeg;

    const armGroup = new THREE.Group();
    armGroup.position.set(0.48, 1.54, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.2), slateArmor);
    arm.position.y = -0.25;
    armGroup.add(arm);
    // Glowing shock baton
    const baton = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.88, 6), orangeGlow);
    baton.position.set(0, -0.58, 0.34);
    baton.rotation.x = Math.PI / 2.2;
    armGroup.add(baton);
    root.add(armGroup);
    weaponArm = armGroup;

    const offArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), slateArmor);
    offArm.position.set(-0.48, 1.28, 0);
    root.add(offArm);
  } else if (kind === 'sniper') {
    name = 'Holo-Sniper';
    maxHp = 90;
    speed = 6.2;
    attackRange = 36;
    attackCooldown = 2.8;
    damage = 22;
    rewardMoney = 48;
    rewardXp = 58;
    radius = 0.85;
    height = 2.1;

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.9, 7), darkArmor);
    torso.position.y = 1.28;
    torso.castShadow = true;
    root.add(torso);

    const cloak = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.92, 0.08), slateArmor);
    cloak.position.set(0, 1.2, -0.24);
    cloak.rotation.x = 0.14;
    root.add(cloak);

    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), darkArmor);
    head.position.y = 1.9;
    root.add(head);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 8), redGlow);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0.06, 1.9, 0.18);
    root.add(lens);

    const lLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.86, 6), darkArmor);
    lLeg.position.set(-0.17, 0.44, 0);
    const rLeg = lLeg.clone();
    rLeg.position.x = 0.17;
    root.add(lLeg, rLeg);
    leftLeg = lLeg;
    rightLeg = rLeg;

    const rifleGroup = new THREE.Group();
    rifleGroup.position.set(0.34, 1.48, 0.2);
    const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 1.35), slateArmor);
    rifle.position.z = 0.45;
    rifleGroup.add(rifle);
    const barrelTip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.24), redGlow);
    barrelTip.position.z = 1.12;
    rifleGroup.add(barrelTip);
    root.add(rifleGroup);
    weaponArm = rifleGroup;

    // 3D Telegraph Red Laser Sight
    const laserGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6);
    laserGeo.translate(0, 0.5, 0);
    laserGeo.rotateX(Math.PI / 2);
    laserMesh = new THREE.Mesh(
      laserGeo,
      new THREE.MeshBasicMaterial({
        color: '#ef4444',
        transparent: true,
        opacity: 0.78,
      }),
    );
    laserMesh.position.set(0.34, 1.48, 1.25);
    laserMesh.visible = false;
    root.add(laserMesh);
  } else if (kind === 'medic' || kind === 'spark') {
    const medic = kind === 'medic';
    name = medic ? 'Vektor Medic' : 'Rogue Spark';
    maxHp = medic ? 85 : 150;
    speed = medic ? 7 : 8.8;
    attackRange = medic ? 16 : 18;
    attackCooldown = medic ? 2.3 : 1.5;
    damage = medic ? 6 : 15;
    rewardMoney = medic ? 34 : 64;
    rewardXp = medic ? 40 : 76;
    radius = 0.85;
    height = 2.0;
    const body = medic ? slateArmor : darkArmor;
    const glow = medic ? new THREE.MeshStandardMaterial({ color: '#4ade80', emissive: '#22c55e', emissiveIntensity: 1.6 }) : new THREE.MeshStandardMaterial({ color: '#c084fc', emissive: '#a855f7', emissiveIntensity: 2 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.84, 0.42), body);
    torso.position.y = 1.28;
    torso.castShadow = true;
    root.add(torso);
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), body);
    head.position.y = 1.92;
    root.add(head);
    const mark = new THREE.Mesh(medic ? new THREE.BoxGeometry(0.3, 0.3, 0.06) : new THREE.OctahedronGeometry(0.22), glow);
    mark.position.set(0, 1.4, 0.24);
    root.add(mark);
    const lLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.84, 7), body);
    lLeg.position.set(-0.2, 0.44, 0);
    const rLeg = lLeg.clone();
    rLeg.position.x = 0.2;
    root.add(lLeg, rLeg);
    leftLeg = lLeg;
    rightLeg = rLeg;
  } else if (kind === 'enforcer') {
    name = 'Shield Enforcer';
    maxHp = 175;
    speed = 5.4;
    attackRange = 17;
    attackCooldown = 1.45;
    damage = 14;
    rewardMoney = 58;
    rewardXp = 68;
    radius = 1.05;
    height = 2.35;
    frontalShieldMax = 90;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.02, 0.58), darkArmor);
    torso.position.y = 1.4;
    torso.castShadow = true;
    root.add(torso);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.5, 0.64), crimsonAccent);
    chestPlate.position.y = 1.54;
    root.add(chestPlate);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.42), darkArmor);
    head.position.y = 2.12;
    root.add(head);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.06), cyanGlow);
    visor.position.set(0, 2.13, 0.22);
    root.add(visor);

    const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.92, 0.34), slateArmor);
    lLeg.position.set(-0.26, 0.46, 0);
    const rLeg = lLeg.clone();
    rLeg.position.x = 0.26;
    root.add(lLeg, rLeg);
    leftLeg = lLeg;
    rightLeg = rLeg;

    const cannonArm = new THREE.Group();
    cannonArm.position.set(0.64, 1.48, 0.18);
    const blaster = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.82), slateArmor);
    blaster.position.z = 0.32;
    cannonArm.add(blaster);
    root.add(cannonArm);
    weaponArm = cannonArm;

    // Frontal translucent hard-light shield
    frontalShieldMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 1.75, 0.09),
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0284c7',
        emissiveIntensity: 1.25,
        transparent: true,
        opacity: 0.48,
        roughness: 0.1,
      }),
    );
    frontalShieldMesh.position.set(-0.1, 1.28, 0.78);
    root.add(frontalShieldMesh);
  } else if (kind === 'mech') {
    name = 'Siege Mech';
    maxHp = 440;
    speed = 4.3;
    attackRange = 28;
    attackCooldown = 1.55;
    damage = 20;
    rewardMoney = 145;
    rewardXp = 160;
    radius = 1.85;
    height = 4.1;

    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.85, 1.6), darkArmor);
    hull.position.y = 2.65;
    hull.castShadow = true;
    root.add(hull);

    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.65, 0.55), crimsonAccent);
    cockpit.position.set(0, 3.05, 0.72);
    root.add(cockpit);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.14), redGlow);
    visor.position.set(0, 3.08, 0.98);
    root.add(visor);

    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.72, 1.35), slateArmor);
      pod.position.set(side * 1.42, 3.0, 0.22);
      pod.castShadow = true;
      root.add(pod);
      const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.55, 8), redGlow);
      muzzle.rotation.x = Math.PI / 2;
      muzzle.position.set(side * 1.42, 3.0, 0.98);
      root.add(muzzle);
    }

    const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.75, 0.7), slateArmor);
    lLeg.position.set(-0.62, 0.9, 0);
    const rLeg = lLeg.clone();
    rLeg.position.x = 0.62;
    root.add(lLeg, rLeg);
    leftLeg = lLeg;
    rightLeg = rLeg;
  } else if (kind === 'boss_sledge') {
    name = 'Captain Sledge';
    bossTitle = 'Vektor Harbor Enforcer · 2-Phase Mini-Boss';
    maxHp = 780;
    speed = 6.2;
    attackRange = 5.2;
    attackCooldown = 2.0;
    damage = 22;
    rewardMoney = 280;
    rewardXp = 260;
    radius = 1.6;
    height = 3.25;
    maxPhases = 2;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.45, 0.95), darkArmor);
    torso.position.y = 1.85;
    torso.castShadow = true;
    root.add(torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.68, 1.04), hazardGold);
    chest.position.y = 2.15;
    root.add(chest);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), darkArmor);
    head.position.y = 2.86;
    root.add(head);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.1), orangeGlow);
    visor.position.set(0, 2.88, 0.34);
    root.add(visor);

    const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.15, 0.54), slateArmor);
    lLeg.position.set(-0.44, 0.58, 0);
    const rLeg = lLeg.clone();
    rLeg.position.x = 0.44;
    root.add(lLeg, rLeg);
    leftLeg = lLeg;
    rightLeg = rLeg;

    // Hydraulic Seismic Hammer Arm
    const hammerGroup = new THREE.Group();
    hammerGroup.position.set(1.02, 2.18, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.1, 0.42), slateArmor);
    arm.position.y = -0.42;
    hammerGroup.add(arm);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.1, 8), darkArmor);
    shaft.position.set(0, -0.92, 0.65);
    shaft.rotation.x = Math.PI / 2.4;
    hammerGroup.add(shaft);
    const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.72, 1.15), hazardGold);
    hammerHead.position.set(0, -1.18, 1.45);
    hammerHead.castShadow = true;
    hammerGroup.add(hammerHead);
    const hammerCore = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.25, 0.55), orangeGlow);
    hammerCore.position.set(0, -1.18, 1.45);
    hammerGroup.add(hammerCore);
    root.add(hammerGroup);
    weaponArm = hammerGroup;
  } else if (kind === 'boss_krell') {
    name = 'Warden Krell';
    bossTitle = 'Rail Yard Aegis Commander · 2-Phase Boss';
    maxHp = 1150;
    speed = 5.4;
    attackRange = 26;
    attackCooldown = 1.8;
    damage = 25;
    rewardMoney = 420;
    rewardXp = 380;
    radius = 1.9;
    height = 3.7;
    maxPhases = 2;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.7, 1.2), darkArmor);
    torso.position.y = 2.15;
    torso.castShadow = true;
    root.add(torso);

    const reactor = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), cyanGlow);
    reactor.position.set(0, 2.25, 0.66);
    root.add(reactor);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.58, 0.65), slateArmor);
    head.position.y = 3.28;
    root.add(head);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.1), cyanGlow);
    visor.position.set(0, 3.3, 0.34);
    root.add(visor);

    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), crimsonAccent);
      pauldron.position.set(side * 1.24, 2.65, 0);
      root.add(pauldron);
    }

    const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.32, 0.62), slateArmor);
    lLeg.position.set(-0.52, 0.66, 0);
    const rLeg = lLeg.clone();
    rLeg.position.x = 0.52;
    root.add(lLeg, rLeg);
    leftLeg = lLeg;
    rightLeg = rLeg;

    // Aegis Shield Dome (active while Shield Pylons stand)
    bossDomeMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.65, 1),
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0284c7',
        emissiveIntensity: 1.15,
        transparent: true,
        opacity: 0.28,
        wireframe: false,
      }),
    );
    bossDomeMesh.position.y = 2.0;
    bossDomeMesh.visible = false;
    root.add(bossDomeMesh);
  } else {
    // boss_voss (Apex Prime 3-Phase Finale)
    name = 'Director Victor Voss';
    bossTitle = 'CEO, Voss Dynamics';
    maxHp = 1650;
    speed = 7.4;
    attackRange = 32;
    attackCooldown = 1.6;
    damage = 28;
    rewardMoney = 750;
    rewardXp = 600;
    radius = 1.75;
    height = 3.6;
    maxPhases = 3;

    const whiteAlloy = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.24,
      metalness: 0.62,
    });

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.48, 1.55, 8), whiteAlloy);
    torso.position.y = 2.0;
    torso.castShadow = true;
    root.add(torso);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), redGlow);
    core.position.set(0, 2.18, 0.65);
    root.add(core);

    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), whiteAlloy);
    head.position.y = 3.05;
    root.add(head);

    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.04, 6, 16), hazardGold);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 3.4;
    root.add(crown);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.1), redGlow);
    visor.position.set(0, 3.05, 0.32);
    root.add(visor);

    // Swept Apex Prime Mech-Wings
    const wings = new THREE.Group();
    wings.position.set(0, 2.3, -0.55);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Mesh(
          new THREE.BoxGeometry(1.9 - i * 0.25, 0.22, 0.08),
          i === 1 ? redGlow : hazardGold,
        );
        blade.position.set(side * (1.25 + i * 0.15), 0.35 - i * 0.38, -0.15);
        blade.rotation.z = side * (0.28 - i * 0.22);
        wings.add(blade);
      }
    }
    root.add(wings);
    wingsMesh = wings;

    const lLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 1.25, 7), darkArmor);
    lLeg.position.set(-0.34, 0.68, 0);
    const rLeg = lLeg.clone();
    rLeg.position.x = 0.34;
    root.add(lLeg, rLeg);
    leftLeg = lLeg;
    rightLeg = rLeg;

    // Sweeping Solar Beam mesh
    const beamGeo = new THREE.CylinderGeometry(0.22, 0.22, 1, 8);
    beamGeo.translate(0, 0.5, 0);
    beamGeo.rotateX(Math.PI / 2);
    laserMesh = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: '#f97316',
        transparent: true,
        opacity: 0.75,
      }),
    );
    laserMesh.position.set(0, 2.2, 0.7);
    laserMesh.visible = false;
    root.add(laserMesh);

    bossDomeMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.75, 1),
      new THREE.MeshStandardMaterial({
        color: '#a855f7',
        emissive: '#7e22ce',
        emissiveIntensity: 1.2,
        transparent: true,
        opacity: 0.26,
      }),
    );
    bossDomeMesh.position.y = 2.05;
    bossDomeMesh.visible = false;
    root.add(bossDomeMesh);
  }

  // Burn visual flames (hidden until ignited by Solaris Inferno)
  const burnMesh = new THREE.Mesh(
    new THREE.ConeGeometry(radius * 0.75, height * 0.65, 6),
    new THREE.MeshBasicMaterial({
      color: '#f97316',
      transparent: true,
      opacity: 0.68,
    }),
  );
  burnMesh.position.y = height * 0.52;
  burnMesh.visible = false;
  root.add(burnMesh);

  // Floating world-space health bar (regular enemies; bosses also get HUD Boss Bar)
  const barWidth = isBoss ? 2.4 : kind === 'mech' ? 2.0 : 1.25;
  const hpBarBg = new THREE.Mesh(
    new THREE.PlaneGeometry(barWidth, 0.16),
    new THREE.MeshBasicMaterial({ color: '#0f172a', side: THREE.DoubleSide }),
  );
  hpBarBg.position.set(0, height + 0.55, 0);
  root.add(hpBarBg);

  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(barWidth - 0.05, 0.1),
    new THREE.MeshBasicMaterial({
      color: isBoss ? '#f59e0b' : '#ef4444',
      side: THREE.DoubleSide,
    }),
  );
  hpBarFill.position.set(0, height + 0.55, 0.015);
  root.add(hpBarFill);

  return {
    id: nextEnemyId++,
    level: 1,
    kind,
    name,
    bossTitle,
    isBoss,
    mesh: root,
    hpBarFill,
    hpBarBg,
    hp: maxHp,
    maxHp,
    speed,
    attackRange,
    attackCooldown,
    attackTimer: 0.7 + Math.random() * 0.8,
    damage,
    rewardMoney,
    rewardXp,
    radius,
    height,
    hitFlashTimer: 0,
    st: newEnemyStatus(),
    staggerTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    burnTickAccum: 0,
    burnMesh,
    frontalShieldHp: frontalShieldMax,
    frontalShieldMax,
    frontalShieldMesh,
    laserMesh,
    sniperAimTimer: 0,
    phase: 1,
    maxPhases,
    shieldActive: false,
    bossDomeMesh,
    telegraphKind: null,
    telegraphTimer: 0,
    telegraphMax: 1.2,
    telegraphRadius: 7.5,
    telegraphTarget: new THREE.Vector3(x, 0, z),
    telegraphRingMesh: null,
    telegraphLabel: null,
    rotorMesh,
    weaponArm,
    leftLeg,
    rightLeg,
    wingsMesh,
    velocity: new THREE.Vector3(),
    homePos: new THREE.Vector3(x, 0, z),
    strafeSign: Math.random() > 0.5 ? 1 : -1,
    alive: true,
    keepParts: [hpBarBg, hpBarFill, burnMesh, laserMesh, bossDomeMesh, frontalShieldMesh].filter((o): o is THREE.Mesh => !!o),
  };
}
